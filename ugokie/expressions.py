"""閉じた目と開いた口を、独立した絵として用意する。つぶしたり図形で描いたりすると手描きに見えない。"""
from __future__ import annotations

import hashlib
import io
from pathlib import Path
from typing import Dict, Optional

import cv2
import numpy as np
from PIL import Image, ImageDraw

from .layers import Layer, split_sides

SIZE = 2048
EYE_PARTS = [f"{n}_{s}" for n in ("eye_white", "iris", "highlight", "lash_lower", "lash_upper") for s in "RL"]
KEEP = (
    "Edit the attached close-up of an anime face without hair or eyebrows. Keep the exact same framing, scale, position, "
    "skin color, blush and shading. Do not zoom, crop, rotate or recenter, and add no hair, eyebrows{also} or text. ")
COMMON = KEEP.format(also=", nose") + (
    "Change only the eyes, in the same line art style and the same lash color, at the same place and the same width as the open eyes. ")
PROMPTS = {
    "smile": COMMON + "Both eyes are closed in a happy smile: each eye is one clean upward arch, thick in the middle and "
             "tapering at both ends, with two or three short lashes at the outer corner. No lower lash line, no eyelid "
             "crease, no iris, no white; only plain skin below and above the arch.",
    "shut": COMMON + "Both eyes are gently and naturally closed as in the middle of a blink: each eye is one clean soft "
            "downward curve like a shallow bowl, sitting slightly below the middle of the open eye, tapering at the inner "
            "end, with a few short lashes at the outer corner. No lower lash line below it, no iris, no white; only plain skin.",
}
MOUTH = KEEP.format(also="") + (
    "Keep the eyes and nose unchanged. Change only the mouth, in the same line art style: a gentle, happy open smile at the "
    "same place, slightly wider than the closed mouth and about 60 percent as tall as it is wide, with a gently curved upper "
    "lip line whose corners turn up, a rounded lower edge, a thin clean dark red-brown outline that closes all the way "
    "around, a dark warm interior, a narrow strip of white upper teeth and a soft pink tongue. No lipstick, no fangs, no chin line.")
OPEN = 0.6  # 描かれた口は、mouthOpen がこの値のとき本来の縦横比になる


def face_box(parts: Dict[str, Layer]):
    x, y, w, h = parts["face"].cropped(threshold=64, pad=0).box
    side = 1.12 * max(w, h)
    return x + w / 2 - side / 2, y + h / 2 - side / 2, side, side


def close_up(parts: Dict[str, Layer], names) -> Image.Image:
    """髪のない顔に指定パーツを重ね、肌色の背景に拡大したもの。"""
    x, y, side, _ = face_box(parts)
    k = SIZE / side
    out = Image.new("RGBA", (SIZE, SIZE), (253, 240, 230, 255))
    for name in ("face", *names):
        if name in parts:
            a, b, w, h = parts[name].box
            out.alpha_composite(Layer(parts[name].image, ((a - x) * k, (b - y) * k, w * k, h * k)).on_canvas(out.size))
    return out.convert("RGB")


def lines(drawn: Image.Image, bare: Image.Image, zones) -> Image.Image:
    """既知の肌の上の暗い線 → 正確な線の色を持つ透明レイヤー。"""
    ink = np.asarray(drawn.convert("RGB").resize(bare.size, Image.Resampling.LANCZOS)).astype(np.float32)
    skin = np.asarray(bare).astype(np.float32)
    alpha = ((skin - ink) / np.maximum(skin - 12, 60)).max(axis=2)
    alpha = np.clip((alpha - 0.1) / 0.8, 0, 1)
    colour = np.clip(skin + (ink - skin) / np.maximum(alpha, 0.15)[..., None], 0, 255)
    # あごと耳の輪郭は少しずれて返ってくる。まつ毛が触れることがあるので、先に消す。
    grey = np.asarray(bare.convert("L"))
    outline = cv2.morphologyEx(grey, cv2.MORPH_BLACKHAT, np.ones((31, 31), np.uint8)) > 14
    alpha[cv2.dilate(outline.astype(np.uint8), np.ones((13, 13), np.uint8)) > 0] = 0
    # そのあと、目を中心とする線だけを残す。薄い影では 2 本の線をつながない。
    count, zone, stats, centre = cv2.connectedComponentsWithStats((alpha > 0.3).astype(np.uint8))
    inside = np.array([stats[i][4] > 60 and any(x0 < cx < x1 and y0 < cy < y1 for x0, y0, x1, y1 in zones)
                       for i, (cx, cy) in enumerate(centre)])
    inside[0] = False
    near = cv2.dilate(inside[zone].astype(np.uint8), np.ones((9, 9), np.uint8)).astype(np.float32)
    alpha *= cv2.GaussianBlur(near, (0, 0), 1.5)
    return Image.fromarray(np.dstack([colour, alpha * 255]).round().astype(np.uint8))


def mouth_shape(drawn: Image.Image, bare: Image.Image, zone) -> Image.Image:
    """開いた口を 1 つの塊として取り出す。輪郭の内側すべて（歯も含む）。"""
    ink = np.asarray(drawn.convert("RGB").resize(bare.size, Image.Resampling.LANCZOS)).astype(np.float32)
    skin = np.asarray(bare).astype(np.float32)
    differs = (np.abs(ink - skin).max(axis=2) > 40).astype(np.uint8)
    x0, y0, x1, y1 = (max(0, int(v)) for v in zone)
    window = np.zeros_like(differs)
    window[y0:y1, x0:x1] = cv2.morphologyEx(differs[y0:y1, x0:x1], cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    shapes, _ = cv2.findContours(window, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not shapes:
        raise ValueError("The drawing shows no open mouth: delete its picture in raw/expressions and run again")
    solid = np.zeros_like(differs)
    cv2.drawContours(solid, [max(shapes, key=cv2.contourArea)], -1, 1, cv2.FILLED)
    alpha = cv2.GaussianBlur(cv2.erode(solid, np.ones((3, 3), np.uint8)).astype(np.float32), (0, 0), 1.2)
    return Image.fromarray(np.dstack([ink, alpha * 255]).round().astype(np.uint8))


def paint(kind: str, eyes: Dict[str, tuple], dark) -> Image.Image:
    """絵がない場合：片目につき、先細りの曲線 1 本と短い目尻のまつ毛。`eyes`：side -> x, y, w, h。"""
    out = Image.new("RGBA", (SIZE, SIZE), (*dark, 0))
    pen = ImageDraw.Draw(out)
    for side, (x, y, w, h) in eyes.items():
        out_dir = 1 if side == "L" else -1
        t = np.linspace(-1, 1, 60)
        cx, half = x + w / 2, w * 0.54
        bend = h * (0.34 if kind == "smile" else -0.16)
        cy = y + h * (0.56 if kind == "smile" else 0.66)
        mid = cy + bend * (t ** 2) - bend * 0.5
        thick = h * 0.085 * (1 - 0.82 * np.abs(t) ** 2.4) * (1 + 0.35 * t * out_dir)
        xs = cx + half * t
        pen.polygon([*zip(xs, mid - thick), *zip(xs[::-1], (mid + thick)[::-1])], fill=(*dark, 255))
        for at, reach in ((0.72, 0.2), (0.96, 0.26)):
            i = int(round((at * out_dir + 1) / 2 * 59))
            px, py, r = xs[i], mid[i], w * reach
            pen.polygon([(px - out_dir * w * 0.09, py - h * 0.03), (px + out_dir * w * 0.02, py + h * 0.05),
                         (px + out_dir * r * 0.8, py - r * (0.35 if kind == "shut" else 0.18))], fill=(*dark, 255))
    return out


def add(parts: Dict[str, Layer], folder: Optional[Path] = None, editor=None, log=print) -> None:
    """lash_smile_*、lash_shut_* と、描かれた mouth_inside を加える。`editor` が描き、`folder` に保存する。
    editor がなければ、まつ毛は図形で描き、口はそのままにする。"""
    def draw(kind: str, picture: Image.Image, prompt: str) -> Image.Image:
        buf = io.BytesIO()
        picture.save(buf, "PNG")
        path = Path(folder) / f"{kind}-{hashlib.sha256(buf.getvalue() + prompt.encode()).hexdigest()[:16]}.png"
        if not path.is_file():
            log(f"[expressions] drawing {kind} ...")
            path.parent.mkdir(parents=True, exist_ok=True)
            editor(picture, prompt).save(path)
        return Image.open(path).convert("RGB")

    if "face" not in parts:
        return
    x, y, side, _ = face_box(parts)
    k = SIZE / side
    bare = close_up(parts, ())
    if editor is not None and "mouth_line" in parts:
        drawn = draw("mouth", close_up(parts, ["nose", "mouth_line", *EYE_PARTS]), MOUTH)
        a, b, w, h = parts["mouth_line"].cropped(threshold=64, pad=0).box
        cx, cy = (a + w / 2 - x) * k, (b + h / 2 - y) * k
        reach = w * k
        solid = Layer(mouth_shape(drawn, bare, (cx - reach, cy - reach * 0.45, cx + reach, cy + reach)), (x, y, side, side)).cropped(pad=1)
        a, b, w, h = solid.box
        parts["mouth_inside"] = Layer(solid.image, (a, b, w, h / OPEN))
    if not all(f"{n}_{s}" in parts for n in ("eye_white", "lash_upper") for s in "RL") or "lash_shut_L" in parts:
        return
    eyes, zones = {}, []
    for s in "RL":
        a, b, w, h = parts[f"eye_white_{s}"].cropped(threshold=64, pad=0).box
        ex, ey, ew, eh = eyes[s] = ((a - x) * k, (b - y) * k, w * k, h * k)
        zones.append((ex - ew * 0.15, ey - eh * 0.4, ex + ew * 1.15, ey + eh * 1.4))
    middle = x + sum(e[0] + e[2] / 2 for e in eyes.values()) / 2 / k
    lash = np.asarray(parts["lash_upper_L"].image)
    solid = lash[lash[..., 3] > 200][:, :3]
    dark = tuple(int(v) for v in (np.median(solid, axis=0) if len(solid) else (60, 30, 35)))
    picture = close_up(parts, EYE_PARTS) if editor is not None else None
    for kind, prompt in PROMPTS.items():
        flat = lines(draw(kind, picture, prompt), bare, zones) if picture else paint(kind, eyes, dark)
        for s, half in zip("RL", split_sides(Layer(flat, (x, y, side, side)), middle)):
            parts[f"lash_{kind}_{s}"] = half.cropped()
