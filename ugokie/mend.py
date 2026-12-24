"""2 回に分けて得た全身のレイヤーを元絵と見比べ、重ねたときの食い違いを直す。

足すのは元絵の画素だけで、新しくは描かない。"""
from __future__ import annotations

from typing import Dict, Optional, Tuple

import cv2
import numpy as np
from PIL import Image

from .layers import Layer

ORDER = ("back_hair", "body", "arms", "head", "headwear")
#: 色の差（0〜255）がこれを超えたら、別の物が描かれているとみなす。
WRONG = 45


def figure_mask(picture: Image.Image) -> Optional[np.ndarray]:
    """キャラクターの範囲（0〜1）。透明度か無地の背景から求め、どちらもなければ None。"""
    data = np.asarray(picture.convert("RGBA"))
    a = data[..., 3]
    if (a < 8).mean() > 0.02:
        return a.astype(np.float32) / 255
    rgb = data[..., :3].astype(np.int16)
    edge = np.concatenate([rgb[:4].reshape(-1, 3), rgb[:, :4].reshape(-1, 3), rgb[:, -4:].reshape(-1, 3)])
    colour = np.median(edge, axis=0)
    if (np.abs(edge - colour).max(axis=1) > 14).mean() > 0.02:
        return None
    plain = (np.abs(rgb - colour).max(axis=2) <= 14).astype(np.uint8)
    # 外周とつながった部分だけが背景。服の中の同じ色は残す。
    _, labels = cv2.connectedComponents(plain, connectivity=4)
    rim = np.unique(np.concatenate([labels[0], labels[:, 0], labels[:, -1]]))
    return 1 - (np.isin(labels, rim[rim > 0]) & (plain > 0)).astype(np.float32)


def _blur(a: np.ndarray, sigma: float) -> np.ndarray:
    return cv2.GaussianBlur(a.astype(np.float32), (0, 0), max(0.3, sigma))


def _disc(size: float) -> np.ndarray:
    n = max(3, int(round(size)) | 1)
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))


def _pieces(mask: np.ndarray, minimum: float):
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    return [labels == i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] >= minimum]


class _Stack:
    def __init__(self, layers: Dict[str, np.ndarray], drawn: np.ndarray, solid: np.ndarray):
        self.layers, self.drawn, self.solid = layers, drawn, solid

    def cover(self, *skip) -> np.ndarray:
        clear = np.ones(self.solid.shape, np.float32)
        for name, a in self.layers.items():
            if name not in skip:
                clear *= 1 - a[..., 3] / 255
        return 1 - clear

    def error(self, backdrop: np.ndarray) -> np.ndarray:
        out = np.broadcast_to(backdrop, self.drawn.shape).astype(np.float32)
        for a in self.layers.values():
            k = a[..., 3:4] / 255
            out = out * (1 - k) + a[..., :3] * k
        return np.abs(out - self.drawn).mean(axis=2)

    def wrong(self, backdrop) -> float:
        """目に見えて違う画素が、キャラクターの面積に占める割合（%）。"""
        return round(float((self.error(backdrop) > WRONG).sum() / max(1, (self.solid > 0.2).sum()) * 100), 2)


def mend(figure: Dict[str, Layer], source: Image.Image, solid: Optional[np.ndarray]) -> Tuple[Dict[str, Layer], dict]:
    """(直したレイヤー, 報告)。元絵の背景が無地でも透明でもなければ、そのまま返す。"""
    names = [n for n in ORDER if n in figure]
    whole = (0, 0, *source.size)
    if solid is None or "head" not in names or any(tuple(figure[n].box) != whole for n in names):
        return figure, {"result": "skipped: the background is not plain"}
    size = max((figure[n].image.size for n in names), key=lambda s: s[0] * s[1])
    fit = lambda im: im if im.size == size else im.resize(size, Image.Resampling.LANCZOS)
    layers = {n: np.asarray(fit(figure[n].image)).astype(np.float32) for n in names}
    drawn = np.asarray(fit(source.convert("RGB"))).astype(np.float32)
    solid = cv2.resize(solid, size, interpolation=cv2.INTER_AREA)
    empty = solid < 0.02
    backdrop = np.median(drawn[empty], axis=0) if empty.any() else np.zeros(3)
    stack = _Stack(layers, drawn, solid)
    report = {"wrong before %": stack.wrong(backdrop)}

    ys, xs = np.nonzero(layers["head"][..., 3] > 128)
    if not len(xs):
        return figure, {"result": "skipped: the head is empty"}
    x0, x1 = np.percentile(xs, [1, 99])
    y0, y1 = np.percentile(ys, [1, 99])
    tall = min(y1 - y0, 1.3 * (x1 - x0))
    unit = tall / 100  # すべての距離は頭の高さを基準にする
    rows = np.arange(size[1], dtype=np.float32)[:, None]

    if "back_hair" in layers:
        _trim_hair(stack, backdrop, unit, y0 + tall, rows)
    if "body" in layers:
        _show_collar(stack, unit, (x0 + x1) / 2, y0, tall)
    report["pieces put back"] = _put_back(stack, backdrop, unit)
    _match_tone(stack, names, backdrop, unit)
    report["wrong after %"] = stack.wrong(backdrop)
    if report["wrong after %"] > report["wrong before %"]:
        return figure, {**report, "result": "kept as they were"}
    out = dict(figure)
    for n, a in layers.items():
        out[n] = Layer(Image.fromarray(a.round().clip(0, 255).astype(np.uint8)), whole)
    return out, report


def _trim_hair(stack: _Stack, backdrop, unit: float, chin: float, rows) -> None:
    """元絵にない後ろ髪の毛束を消す。隠れた髪は、顔の後ろと、見えている毛束の近くだけ残す。"""
    hair = stack.layers["back_hair"]
    hidden = stack.cover("back_hair") > 0.5
    wrong = (_blur(stack.error(backdrop), 0.6 * unit) > WRONG) & ~hidden
    seen = ((hair[..., 3] > 60) & ~hidden & (stack.solid > 0.3) & ~wrong).astype(np.uint8)
    seen = cv2.morphologyEx(seen, cv2.MORPH_OPEN, _disc(unit))
    distance = cv2.distanceTransform(1 - seen, cv2.DIST_L2, 5)
    behind = np.maximum(np.clip((chin + 8 * unit - rows) / (12 * unit), 0, 1),
                        np.clip((22 * unit - distance) / (10 * unit), 0, 1))
    outline = np.minimum(1, _blur(stack.solid, 0.25 * unit) * 1.6)
    keep = np.where(hidden, behind, np.where(wrong, 0, outline))
    hair[..., 3] *= np.clip(_blur(keep, 0.2 * unit), 0, 1)
    # 本体から離れ、ほとんど隠れている切れ端は、髪ではなく服のすき間に描かれた物。
    pieces = _pieces(hair[..., 3] > 8, 1)
    main = max(pieces, key=np.count_nonzero, default=None)
    for piece in pieces:
        if piece is not main and hidden[piece].mean() > 0.5:
            hair[..., 3][piece] = 0


def _show_collar(stack: _Stack, unit: float, middle: float, top: float, tall: float) -> None:
    """頭の層の首が襟を隠している所では、元絵に近い体の層を見せる。髪には触らない。"""
    head, body = stack.layers["head"], stack.layers["body"]
    height, width = stack.solid.shape
    rows, columns = np.arange(height)[:, None], np.arange(width)[None, :]
    cheek = head[int(top + 0.62 * tall):int(top + 0.8 * tall), int(middle - 12 * unit):int(middle + 12 * unit)]
    cheek = cheek[cheek[..., 3] > 250]
    if not len(cheek):
        return
    skin = np.abs(head[..., :3] - np.median(cheek[..., :3], axis=0)).mean(axis=2) < 60
    neck = skin & (rows > top + 0.7 * tall) & (np.abs(columns - middle) < 0.4 * tall)
    far = lambda a: _blur(np.abs(a[..., :3] - stack.drawn).mean(axis=2), 0.8 * unit)
    better = ((far(body) + 4 < far(head)) & (body[..., 3] > 200) & (head[..., 3] > 0) & neck).astype(np.uint8)
    better = cv2.morphologyEx(cv2.morphologyEx(better, cv2.MORPH_CLOSE, _disc(3 * unit)), cv2.MORPH_OPEN, _disc(2 * unit))
    head[..., 3] *= 1 - _blur(better, 0.25 * unit)


def _match_tone(stack: _Stack, names, backdrop, unit: float) -> None:
    """層ごとの色むらを元絵に合わせ、隠れた所まで広げる。

    それでも違う所は、上の層のかけらなら上に渡し、はみ出しなら消し、欠けた模様なら元絵の画素を入れる。"""
    below = np.broadcast_to(backdrop, stack.drawn.shape).astype(np.float32)
    for i, name in enumerate(names):
        a = stack.layers[name]
        above = np.ones(stack.solid.shape, np.float32)
        for other in names[i + 1:]:
            above *= 1 - stack.layers[other][..., 3] / 255
        seen = ((a[..., 3] > 250) & (above > 0.98)).astype(np.float32)
        if seen.sum() >= 50 * unit * unit:
            _correct(stack, a, names[:i], names[i + 1:], seen, below, unit)
        k = a[..., 3:4] / 255
        below = below * (1 - k) + a[..., :3] * k


def _correct(stack: _Stack, a, lowers, uppers, seen, below, unit: float) -> None:
    a[..., :3] = np.clip(a[..., :3] + _tone(stack.drawn - a[..., :3], seen, unit), 0, 255)
    missing = (_blur(np.abs(stack.drawn - a[..., :3]).mean(axis=2) * seen, 0.3 * unit) > 0.6 * WRONG).astype(np.uint8)
    missing = cv2.morphologyEx(missing, cv2.MORPH_OPEN, _disc(unit))
    mine, beneath = (np.abs(stack.drawn - rgb).mean(axis=2) for rgb in (a[..., :3], below))
    # はみ出しと言えるのは、この層の縁にあって、消しても下に物がある所だけ。
    backed = np.max([stack.layers[n][..., 3] for n in lowers], axis=0) > 230 if lowers else np.zeros(seen.shape, bool)
    edge = cv2.dilate((a[..., 3] < 30).astype(np.uint8), _disc(6 * unit)) > 0
    spots, extra = np.zeros(seen.shape, np.uint8), np.zeros(seen.shape, np.uint8)
    for piece in _pieces(missing, 6 * unit * unit):
        if _hand_up(stack, a, uppers, piece, unit):
            continue
        if edge[piece].any() and backed[piece].mean() > 0.9 and beneath[piece].mean() < 0.95 * mine[piece].mean():
            extra |= piece
        else:
            spots |= piece
    if extra.any():
        # 輪郭線まで一緒に消す。元絵と合っている画素は残す。
        differs = np.clip((mine - 15) / 25, 0, 1)
        reach = _blur(cv2.dilate(extra, _disc(5 * unit)), 0.3 * unit)
        a[..., 3] *= 1 - np.maximum(reach * differs * (beneath < 0.8 * mine) * backed, _blur(extra, 0.3 * unit))
    k = (_blur(cv2.dilate(spots, _disc(1.5 * unit)), 0.3 * unit) * seen)[..., None]
    a[..., :3] = a[..., :3] * (1 - k) + stack.drawn * k


def _hand_up(stack: _Stack, own: np.ndarray, above, piece: np.ndarray, unit: float) -> bool:
    """すぐ上の層と同じ色のかけら（毛先など）なら、その層に渡す。下の層に残すと、動いたときに取り残される。"""
    ys, xs = np.nonzero(piece)
    pad = int(6 * unit) + 2
    cut = (slice(max(0, ys.min() - pad), ys.max() + pad + 1), slice(max(0, xs.min() - pad), xs.max() + pad + 1))
    small, drawn = piece[cut].astype(np.uint8), stack.drawn[cut]
    around = cv2.dilate(small, _disc(8 * unit)) > 0
    colour = np.median(drawn[small > 0], axis=0)
    unlike = lambda rgb: float(np.percentile(np.abs(rgb - colour).mean(axis=1), 25))
    mine = own[cut][..., :3][around & (small == 0) & (own[cut][..., 3] > 200)]
    if not len(mine):
        return False
    for name in reversed(above):
        upper = stack.layers[name][cut]
        near = around & (upper[..., 3] > 200)
        if near.sum() < 0.15 * small.sum() or unlike(upper[..., :3][near]) > min(35, 0.6 * unlike(mine)):
            continue
        differs = np.abs(drawn - own[cut][..., :3]).mean(axis=2)
        k = _blur(cv2.dilate(small, _disc(2 * unit)), 0.3 * unit) * np.clip((differs - 15) / 25, 0, 1)
        top = upper[..., 3] / 255
        both = top + k * (1 - top)
        upper[..., :3] = (upper[..., :3] * top[..., None] + drawn * (k * (1 - top))[..., None]) / np.maximum(both, 1e-4)[..., None]
        upper[..., 3] = both * 255
        return True
    return False


def _tone(gap: np.ndarray, seen: np.ndarray, unit: float) -> np.ndarray:
    """全体の色調の差だけを表す、なめらかな場。細い縁取りや別の物は外れ値として除く。"""
    small = (max(1, int(seen.shape[1] / unit)), max(1, int(seen.shape[0] / unit)))
    weight = cv2.resize(seen, small, interpolation=cv2.INTER_AREA)
    mean = cv2.resize(gap * seen[..., None], small, interpolation=cv2.INTER_AREA) / np.maximum(weight, 1e-3)[..., None]
    spread = lambda w, sigma: _blur(mean * w[..., None], sigma) / np.maximum(_blur(w, sigma), 1e-3)[..., None]
    filled = np.where(weight[..., None] > 0.5, mean, spread(weight, 8))
    # 中央値は 8 ビットでしか求められないので、-255〜255 を半分に縮める。
    middle = cv2.medianBlur(np.clip(filled / 2 + 128, 0, 255).astype(np.uint8), 25).astype(np.float32) * 2 - 256
    weight = weight * (np.abs(mean - middle).max(axis=2) < 40)
    near, far = _blur(weight, 3), _blur(weight, 12)
    k = np.clip(near * 4, 0, 1)[..., None]
    shift = (spread(weight, 3) * k + spread(weight, 12) * (1 - k)) * np.clip(far * 50, 0, 1)[..., None]
    return cv2.resize(shift, seen.shape[::-1], interpolation=cv2.INTER_CUBIC)


def _put_back(stack: _Stack, backdrop, unit: float) -> int:
    """どの層にも入らなかった布やリボンを、元絵の画素で、いちばん長く接している層の下に戻す。"""
    # 髪の輪や光輪の内側など、囲まれた背景は物ではない。
    thing = np.abs(stack.drawn - backdrop).max(axis=2) > 14
    lost = (((stack.solid - stack.cover()) > 0.35) & thing).astype(np.uint8)
    lost = cv2.morphologyEx(lost, cv2.MORPH_OPEN, _disc(unit))
    pieces = _pieces(lost, 16 * unit * unit)
    for piece in pieces:
        around = cv2.dilate(piece.astype(np.uint8), _disc(3 * unit)) > 0
        home = max(stack.layers, key=lambda n: int((stack.layers[n][..., 3][around] > 128).sum()))
        a = stack.layers[home]
        low = stack.solid * (cv2.dilate(piece.astype(np.uint8), _disc(2 * unit)) > 0)
        top = a[..., 3] / 255
        both = top + low * (1 - top)
        a[..., :3] = (a[..., :3] * top[..., None] + stack.drawn * (low * (1 - top))[..., None]) / np.maximum(both, 1e-4)[..., None]
        a[..., 3] = both * 255
    return len(pieces)
