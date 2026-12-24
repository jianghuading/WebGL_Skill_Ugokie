"""服をなびかせる準備。前の裾と袖を体や手から離し、揺れても隙間が見えないようにする。"""
from __future__ import annotations

from typing import Dict, List, Optional

import cv2
import numpy as np
from PIL import Image

from .layers import Layer, merge, scaled_alpha


def free(parts: Dict[str, Layer], size, middle: float, stiff_arms: bool = False, log=print) -> None:
    """`parts` をその場で書き換える。揺らしてよい布が見つからなければ、何も変えない。"""
    unit = _tight(parts["face"])[2] / 2  # 頭の半径。揺れ幅と同じ物差し
    if _split_hem(parts, size):
        log("[cloth] the front of the skirt hangs free from the waist")
    if not stiff_arms:
        loose = _split_sleeves(parts, size, middle, unit)
        if loose:
            log(f"[cloth] sleeves hang free below the hands: {', '.join(loose)} (--stiff-arms keeps them still)")
    if "skirt_back" in parts:
        _pad(parts, "skirt_back", size, unit)
    elif "body" in parts:
        below = [v.hang for k, v in parts.items() if k in ("sleeve_R", "sleeve_L") and v.hang is not None]
        if below:  # スカートとリボンは体に付いたまま、袖だけが揺れる
            _pad(parts, "body", size, unit, max(below))


def _shared(layer: Layer, others: List[Layer], size, folds: bool = False):
    """`layer` のピクセルと、そのうち `others` が同じ絵を示している所。

    `folds`：線のない布でも、ひだの明暗までそろっていれば同じ絵とみなす。"""
    mine = np.asarray(layer.on_canvas(size)).astype(np.float32)
    same = np.zeros(mine.shape[:2], np.uint8)
    for other in others:
        theirs = np.asarray(other.on_canvas(size)).astype(np.float32)
        both = (mine[..., 3] > 100) & (theirs[..., 3] > 100)
        gap = np.where(both, np.abs(mine[..., :3] - theirs[..., :3]).max(axis=2), 255).astype(np.float32)
        near = ((cv2.blur(np.minimum(gap, 120), (5, 5)) < 34) & both).astype(np.uint8)
        near = cv2.morphologyEx(near, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        near = cv2.morphologyEx(near, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
        # 白地に白は証拠にならない。重複した部分なら、線や縁取りも同じはず。
        light = cv2.cvtColor(theirs[..., :3].astype(np.uint8), cv2.COLOR_RGB2GRAY)
        lines = (cv2.morphologyEx(light, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 40) & (near > 0)
        count, zone, stats, _ = cv2.connectedComponentsWithStats(near)
        drawn = np.bincount(zone[lines], minlength=count)
        alike = drawn > 0.12 * stats[:, cv2.CC_STAT_AREA]
        if folds:
            alike |= _same_folds(cv2.cvtColor(mine[..., :3].astype(np.uint8), cv2.COLOR_RGB2GRAY), light, zone, count)
        good = (stats[:, cv2.CC_STAT_AREA] > 300) & alike
        good[0] = False
        same |= good[zone].astype(np.uint8)
    return mine, same


def _same_folds(a: np.ndarray, b: np.ndarray, zone: np.ndarray, count: int) -> np.ndarray:
    """領域ごとに、明暗の付き方が 2 枚で一致しているか。平らな塗りは判断できないので False。"""
    a, b = (cv2.blur(v.astype(np.float32), (3, 3)).astype(np.float64).ravel() for v in (a, b))
    zone = zone.ravel()
    mean = lambda v: np.bincount(zone, weights=v, minlength=count) / np.maximum(1, np.bincount(zone, minlength=count))
    ma, mb = mean(a), mean(b)
    va, vb = mean(a * a) - ma ** 2, mean(b * b) - mb ** 2
    return (va > 9) & (vb > 9) & (mean(a * b) - ma * mb > 0.8 * np.sqrt(np.maximum(va * vb, 1e-6)))


def without(layer: Layer, others: List[Layer], size) -> Layer:
    """`others` がすでに示している部分を `layer` から除き、上端につながらない残りかすも消す。

    モデルは、袖に触れているリボンや裾まで一緒に返すことが多い。"""
    mine, same = _shared(layer, others, size)
    if same.sum() < 200:
        return layer
    kept = ((mine[..., 3] > 100) & (same == 0)).astype(np.uint8)
    kept = cv2.morphologyEx(kept, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    count, zone, stats, _ = cv2.connectedComponentsWithStats(kept)
    if count < 2:
        return layer
    big = [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] > 0.04 * kept.sum()]
    top = min(big, key=lambda i: stats[i, cv2.CC_STAT_TOP])
    # オープニングで欠けた所を戻すとき、除いた部分まで戻さない。
    mask = cv2.dilate((zone == top).astype(np.uint8), np.ones((5, 5), np.uint8)) & (1 - cv2.erode(same, np.ones((3, 3), np.uint8)))
    mask = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 0.8)
    return scaled_alpha(layer, mask)


def without_scraps(layer: Layer, body: Layer, size) -> Layer:
    """腕の層に混ざった、体のリボンや裾の切れ端を除く。袖だけが揺れると二重に見えるため。

    `without` と違い、肩の飾りのような細い部分や、つながっていない部分は残す。"""
    mine, same = _shared(layer, [body], size, folds=True)
    if same.sum() < 200:
        return layer
    solid = mine[..., 3] > 12  # 薄く残った輪郭線も数える
    gone = cv2.dilate(same, _disc(2))
    near = cv2.dilate(gone, _disc(8)) > 0
    # 袖につながったまま残る輪郭線も、除いた所に沿っていれば切れ端とみなす。
    rest = (solid & (gone == 0)).astype(np.uint8)
    thin = rest & (cv2.dilate(cv2.morphologyEx(rest, cv2.MORPH_OPEN, _disc(3)), _disc(1)) == 0)
    count, zone, stats, _ = cv2.connectedComponentsWithStats(thin.astype(np.uint8))
    area, touch = stats[:, cv2.CC_STAT_AREA], np.bincount(zone[near], minlength=count)
    line = (touch > 0.6 * area) | ((touch > 0) & (area < 0.002 * solid.sum()))
    line[0] = False
    gone |= cv2.dilate(line[zone].astype(np.uint8), _disc(1))
    count, zone, stats, _ = cv2.connectedComponentsWithStats((solid & (gone == 0)).astype(np.uint8))
    beside = np.bincount(zone[near], minlength=count) > 0
    scrap = beside & (stats[:, cv2.CC_STAT_AREA] < 0.02 * solid.sum())
    scrap[0] = False
    gone = np.maximum(gone, cv2.dilate(scrap[zone].astype(np.uint8), _disc(2)))
    gone = gone.astype(np.float32)  # 縁はぼかすが、細い線がぼけて残らないよう内側は必ず 0 にする
    return scaled_alpha(layer, 1 - np.maximum(gone, cv2.GaussianBlur(gone, (0, 0), 0.8)))


def _tight(layer: Layer):
    return layer.cropped(threshold=64, pad=0).box


def _bottom(layer: Layer) -> float:
    _, y, _, h = _tight(layer)
    return y + h


def _disc(radius: float) -> np.ndarray:
    r = max(1, int(round(radius)))
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def _split_hem(parts: Dict[str, Layer], size) -> bool:
    """体を腰で分ける。脚と後ろの裾が別になっていて、前の裾が脚より広いときだけ。短パンは動かさない。"""
    if not {"body", "legs", "skirt_back"} <= parts.keys() or {"skirt", "skirt_front"} & parts.keys():
        return False
    body, back = parts["body"], parts["skirt_back"]
    _, legs_top, _, legs_tall = _tight(parts["legs"])
    waist = max(_tight(back)[1], legs_top - 0.2 * legs_tall)
    hem = _bottom(body)
    if hem - waist < 0.1 * legs_tall:
        return False
    rows = slice(int((max(legs_top, waist) + hem) / 2), int(hem))
    cloth, legs = (_spread(np.asarray(parts[k].on_canvas(size))[rows, :, 3]) for k in ("body", "legs"))
    both = (cloth > 0) & (legs > 0)
    if not both.any() or np.median(cloth[both] / legs[both]) < 1.2:
        return False
    y = _rows(body)
    lap = 0.02 * legs_tall  # 境目では動きがほぼ 0 なので、少し重ねれば切れ目は見えない
    parts["body"] = body.keep(np.broadcast_to(y < waist + lap, body.alpha().shape))
    parts["skirt_front"] = body.keep(np.broadcast_to(y > waist - lap, body.alpha().shape))
    parts["skirt_front"].hang = back.hang = waist
    return True


def _spread(alpha: np.ndarray) -> np.ndarray:
    """各行の、左端から右端までの幅。"""
    on = alpha > 128
    return np.where(on.any(axis=1), on.shape[1] - on.argmax(axis=1) - on[:, ::-1].argmax(axis=1), 0)


def _rows(layer: Layer) -> np.ndarray:
    _, y, _, h = layer.box
    return (y + (np.arange(layer.image.height) + 0.5) * h / layer.image.height)[:, None]


def _split_sleeves(parts: Dict[str, Layer], size, middle: float, unit: float):
    """手と持ち物より下に垂れる袖を揺らせるようにし、その側の名前を返す。"""
    skin, loose = _skin(parts["face"]), []
    if "arms_front" in parts and "arms_held" in parts:
        arms = parts["arms_front"]
        low = max(_bottom(parts["arms_held"]), _lowest(arms, skin, unit) or 0)
        x, _, w, _ = arms.box
        column = (x + (np.arange(arms.image.width) + 0.5) * w / arms.image.width)[None, :]
        lap = 0.03 * unit
        halves = {"R": column < middle + lap, "L": column > middle - lap}
        halves = {side: arms.keep(np.broadcast_to(on, arms.alpha().shape)) for side, on in halves.items()}
        loose = [side for side, half in halves.items() if _is_cloth(half, low, unit)]
        for side in loose:
            sleeve = halves.pop(side)
            if "body" in parts and f"ribbon_{side}" not in parts:  # リボンが別にあれば、袖と一緒に揺れる
                sleeve = without_scraps(sleeve, parts["body"], size)
            parts[f"sleeve_{side}"] = sleeve
            parts[f"sleeve_{side}"].hang = low
        if len(loose) == 2:
            del parts["arms_front"]
        elif loose:
            parts["arms_front"] = next(iter(halves.values()))
    for side in "RL":
        arm = parts.get(f"arm_{side}")
        if arm is None:
            continue
        # 肩から揺れるので、手が上のほうにあって袖だけが長く垂れるときに限る。
        _, top, _, tall = _tight(arm)
        low = _lowest(arm, skin, unit)
        if low is not None and low < top + 0.45 * tall and _is_cloth(arm, low, unit):
            arm.hang = low
            loose.append(side)
    return loose


def _is_cloth(layer: Layer, low: float, unit: float) -> bool:
    """`low` より下が、袖と言えるほど長くて広いか。杖や剣のように細い物は揺らさない。"""
    x, _, w, _ = layer.box
    below = (layer.alpha() > 128) & (_rows(layer) > low)
    rows = below.any(axis=1)
    k = w / layer.image.width
    return rows.sum() * layer.box[3] / layer.image.height > unit and np.median(below[rows].sum(axis=1)) * k > 0.6 * unit


def _skin(face: Layer) -> np.ndarray:
    a = np.asarray(face.image)
    return np.median(a[a[..., 3] > 250][:, :3], axis=0).astype(np.float32)


def _lowest(layer: Layer, skin: np.ndarray, unit: float) -> Optional[float]:
    """肌が見える一番下の高さ。白い布と区別するため、明るさだけでなく赤みも比べる。"""
    a = np.asarray(layer.image).astype(np.float32)
    warm, want = a[..., 0] - a[..., 2], skin[0] - skin[2]
    light = np.abs(a[..., :3].mean(axis=2) - skin.mean()) < 45
    on = (a[..., 3] > 200) & light & (warm > 0.6 * want) & (warm < 2 * want + 15)
    k = layer.image.width / layer.box[2]
    on = cv2.morphologyEx(on.astype(np.uint8), cv2.MORPH_OPEN, _disc(0.09 * unit * k))
    count, zone, stats, _ = cv2.connectedComponentsWithStats(on)
    big = [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] > 0.06 * (unit * k) ** 2]
    if not big:
        return None
    last = max(stats[i, cv2.CC_STAT_TOP] + stats[i, cv2.CC_STAT_HEIGHT] for i in big)
    return layer.box[1] + last * layer.box[3] / layer.image.height


def _pad(parts: Dict[str, Layer], name: str, size, unit: float, top: float = 0) -> None:
    """`name` の布を、リボンと袖の下へ広げる。外へ流れたときに背景が見えないように。

    止まっているときは完全に隠れる。外の縁の近くまで広げると、揺れたときにはみ出す。"""
    back = parts[name]
    shown = lambda layer: np.asarray(layer.on_canvas(size))[..., 3] > 250
    cover, posed = np.zeros((size[1], size[0]), bool), {}
    for pid, layer in parts.items():
        if pid.startswith(("ribbon_", "sleeve_", "arms_front")):
            pose = pid.partition("@")[2]
            if pose:
                posed[pose] = posed.get(pose, False) | shown(layer)
            else:
                cover |= shown(layer)
    if posed:
        cover |= np.logical_and.reduce(list(posed.values()))  # どのポーズでも隠れる所だけ
    if not cover.any():
        return
    drawn = np.asarray(back.on_canvas(size))
    mine = (drawn[..., 3] > 250).astype(np.uint8)
    inside = cv2.erode(mine, _disc(0.04 * unit)) > 0  # 縁の線画から色を取らない
    if not inside.any():
        return
    whole = cv2.morphologyEx(np.maximum(mine, cover.astype(np.uint8)), cv2.MORPH_CLOSE, _disc(0.04 * unit))
    # 2 枚が接する所の半透明の縁まで埋める。残すと、揺れたときに細い線が見える。
    under = cv2.dilate(cv2.erode(cover.astype(np.uint8), _disc(1)), _disc(0.05 * unit)) & whole
    room = (cv2.erode(whole, _disc(0.23 * unit)) & under).astype(np.float32)
    room[:int(max(top, back.hang or _tight(back)[1]))] = 0
    far, label = cv2.distanceTransformWithLabels((~inside).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    table = np.zeros((label.max() + 1, 3), np.float32)
    table[label[inside]] = drawn[inside][:, :3]
    colour = cv2.GaussianBlur(table[label], (0, 0), 1.5)
    alpha = np.clip((0.33 * unit - far) / (0.04 * unit), 0, 1) * cv2.GaussianBlur(room, (0, 0), 0.7) * room
    pad = Image.fromarray(np.dstack([colour, alpha * 255]).round().astype(np.uint8))
    parts[name] = merge([Layer(pad, (0, 0, *size)), back])
    parts[name].hang = back.hang
