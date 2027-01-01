"""キャンバス上の自分の位置を知っている画像レイヤー。"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
from PIL import Image

Box = tuple  # キャンバスのピクセル単位の (x, y, w, h)。小数も可


@dataclass
class Layer:
    """RGBA ピクセルと、それが覆うキャンバス上の矩形。キャンバスより高密度でもよい。"""

    image: Image.Image
    box: Box
    #: 布が揺れ始める高さ（キャンバスの y）。なければパーツの上端。
    hang: Optional[float] = None

    def alpha(self) -> np.ndarray:
        return np.asarray(self.image)[..., 3]

    def is_empty(self, threshold: int = 24, minimum: int = 12) -> bool:
        return int((self.alpha() > threshold).sum()) < minimum

    def cropped(self, threshold: int = 8, pad: int = 2) -> "Layer":
        """ぴったり切り抜く。テクスチャ補間がなじむよう、透明な縁を残す。"""
        ys, xs = np.nonzero(self.alpha() > threshold)
        if not len(xs):
            return self
        x0, x1, y0, y1 = xs.min() - pad, xs.max() + 1 + pad, ys.min() - pad, ys.max() + 1 + pad
        x, y, w, h = self.box
        sx, sy = w / self.image.width, h / self.image.height
        tile = Image.new("RGBA", (int(x1 - x0), int(y1 - y0)), (0, 0, 0, 0))
        tile.paste(self.image, (-int(x0), -int(y0)))
        return Layer(tile, (x + x0 * sx, y + y0 * sy, (x1 - x0) * sx, (y1 - y0) * sy), self.hang)

    def on_canvas(self, size) -> Image.Image:
        """キャンバス全体の画像にする。確認と合成に使う。"""
        x, y, w, h = self.box
        if (x, y, w, h) == (0, 0, *size) and self.image.size == tuple(size):
            return self.image.copy()
        x0, y0 = int(np.floor(x)), int(np.floor(y))
        x1, y1 = int(np.ceil(x + w)), int(np.ceil(y + h))
        kx, ky = self.image.width / w, self.image.height / h
        # Pillow は拡大縮小時に自分で乗算済みアルファにする。ここでも行うと縁に色が付く。
        target = (max(1, x1 - x0), max(1, y1 - y0))
        if max(kx, ky) <= 1.5:
            tile = self.image.transform(target, Image.Transform.AFFINE,
                                        (kx, 0, (x0 - x) * kx, 0, ky, (y0 - y) * ky), Image.Resampling.BICUBIC)
        else:
            area = ((x0 - x) * kx, (y0 - y) * ky, (x1 - x) * kx, (y1 - y) * ky)
            tile = self._padded(area).resize(target, Image.Resampling.LANCZOS)
        out = Image.new("RGBA", tuple(size), (0, 0, 0, 0))
        out.paste(tile, (x0, y0))
        return out

    def _padded(self, area) -> Image.Image:
        """透明な縁を付け、`area`（画像ピクセル。はみ出してもよい）で切った画像。"""
        l, t, r, b = (int(round(v)) for v in area)
        tile = Image.new("RGBA", (max(1, r - l), max(1, b - t)), (0, 0, 0, 0))
        tile.paste(self.image, (-l, -t))
        return tile

    def keep(self, mask: np.ndarray) -> "Layer":
        """`mask`（画像ピクセル）が偽の所のアルファを消した同じレイヤー。"""
        data = np.asarray(self.image).copy()
        data[..., 3][~mask] = 0
        return Layer(Image.fromarray(data), self.box)


def premultiply(image: Image.Image) -> Image.Image:
    a = np.asarray(image.convert("RGBA")).astype(np.uint16)
    rgb = (a[..., :3] * a[..., 3:4] + 127) // 255
    return Image.fromarray(np.dstack([rgb, a[..., 3:4]]).astype(np.uint8))


def unpremultiply(image: Image.Image) -> Image.Image:
    a = np.asarray(image).astype(np.float32)
    rgb = a[..., :3] * 255 / np.maximum(a[..., 3:4], 1)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), a[..., 3:4]]).round().astype(np.uint8))


def merge(layers) -> Layer:
    """複数のレイヤーを（奥から手前へ）1 枚に重ねる。解像度は入力の最大に合わせる。"""
    layers = list(layers)
    if len(layers) == 1:
        return layers[0]
    x0 = min(l.box[0] for l in layers)
    y0 = min(l.box[1] for l in layers)
    x1 = max(l.box[0] + l.box[2] for l in layers)
    y1 = max(l.box[1] + l.box[3] for l in layers)
    k = min(max(l.image.width / l.box[2] for l in layers), 4096 / max(x1 - x0, y1 - y0))
    size = (max(1, round((x1 - x0) * k)), max(1, round((y1 - y0) * k)))
    out = Image.new("RGBA", size, (0, 0, 0, 0))
    for l in layers:
        x, y, w, h = l.box
        out.alpha_composite(Layer(l.image, ((x - x0) * k, (y - y0) * k, w * k, h * k)).on_canvas(size))
    return Layer(out, (x0, y0, x1 - x0, y1 - y0))


def scaled_alpha(layer: Layer, mask: np.ndarray) -> Layer:
    """全キャンバスサイズのマスクをアルファに掛ける。"""
    x, y, w, h = layer.box
    a = np.asarray(layer.image).astype(np.float32)
    gx = (np.arange(a.shape[1]) + 0.5) * w / a.shape[1] + x - 0.5
    gy = (np.arange(a.shape[0]) + 0.5) * h / a.shape[0] + y - 0.5
    a[..., 3] *= np.clip(cv2.remap(mask, *[v.astype(np.float32) for v in np.meshgrid(gx, gy)], cv2.INTER_LINEAR), 0, 1)
    return Layer(Image.fromarray(a.round().astype(np.uint8)), layer.box)


def split_sides(layer: Layer, centre: float):
    """左右対のパーツを、`centre`（キャンバスの x）付近の最も空いた列で切る。

    (R, L) を返す。キャラクターの右は、見る人の左側。"""
    a = layer.alpha() > 24
    x, _, w, _ = layer.box
    k = layer.image.width / w
    mid = int(round((centre - x) * k))
    reach = max(2, int(layer.image.width * 0.15))
    lo, hi = max(0, mid - reach), min(a.shape[1], mid + reach + 1)
    if hi <= lo:
        cut = min(max(mid, 0), a.shape[1])
    else:
        filled = a[:, lo:hi].sum(axis=0)
        near = np.abs(np.arange(lo, hi) - mid)
        cut = lo + int(np.lexsort((near, filled))[0])
    columns = np.arange(a.shape[1])[None, :].repeat(a.shape[0], 0)
    return layer.keep(columns < cut), layer.keep(columns >= cut)


def split_rows(layer: Layer):
    """上下に並んだ 2 つの部品を含むレイヤーを、最も大きな隙間で切る。(上, 下) を返す。"""
    rows = (layer.alpha() > 24).any(axis=1)
    idx = np.nonzero(rows)[0]
    if len(idx) < 2:
        return None, layer
    gaps = np.diff(idx)
    best = int(np.argmax(gaps))
    if gaps[best] < 3:
        return None, layer
    cut = int(idx[best] + gaps[best] // 2)
    lines = np.arange(len(rows))[:, None].repeat(layer.image.width, 1)
    return layer.keep(lines < cut), layer.keep(lines >= cut)


def load_rgba(path) -> Image.Image:
    with Image.open(Path(path)) as im:
        return im.convert("RGBA")


def font(size: int):
    from PIL import ImageFont
    try:
        return ImageFont.load_default(size)
    except TypeError:  # Pillow 10.0 は大きさを選べない
        return ImageFont.load_default()


def contact_sheet(items, path, cell: int = 300) -> None:
    """全レイヤーを名前付きでマゼンタの上に並べる。抜けやゴミがすぐ分かる。"""
    from PIL import ImageDraw
    items = list(items)
    cols = min(6, max(1, len(items)))
    rows = max(1, -(-len(items) // cols))
    sheet = Image.new("RGB", (cols * cell, rows * (cell + 20)), "white")
    pen = ImageDraw.Draw(sheet)
    for i, (label, image) in enumerate(items):
        thumb = image.convert("RGBA").copy()
        thumb.thumbnail((cell - 8, cell - 8))
        back = Image.new("RGBA", thumb.size, (255, 0, 255, 255))
        back.alpha_composite(thumb)
        x, y = (i % cols) * cell, (i // cols) * (cell + 20)
        sheet.paste(back.convert("RGB"), (x + (cell - thumb.width) // 2, y + 4))
        pen.text((x + 6, y + cell + 3), str(label), fill="black")
    sheet.save(path, quality=90)
