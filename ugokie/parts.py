"""生のレイヤー → リグの材料になる、名前付き・補修済み・切り抜き済みのパーツ。"""
from __future__ import annotations

from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw

from .layers import Layer, merge, split_rows, split_sides

#: 描画順（奥から手前へ）：(パーツ id, role, side)
ORDER: List[Tuple[str, str, Optional[str]]] = [
    ("tail", "tail", None),
    ("back_hair", "back_hair", None),
    ("arm_R", "arm", "R"), ("arm_L", "arm", "L"),
    ("skirt_back", "cloth", None),
    ("neck", "body", None), ("legs", "body", None), ("body", "body", None),
    ("ribbon_R", "cloth", "R"), ("ribbon_L", "cloth", "L"),
    ("skirt", "skirt", None), ("top", "body", None), ("collar", "body_accessory", None),
    ("arms_front", "body", None),
    ("hands_back", "body", None), ("sleeve_R", "cloth", "R"), ("sleeve_L", "cloth", "L"),
    ("ears", "ear", None), ("face", "face", None),
    ("nose", "nose", None),
    ("eye_white_R", "eye_white", "R"), ("eye_white_L", "eye_white", "L"),
    ("iris_R", "iris", "R"), ("iris_L", "iris", "L"),
    ("highlight_R", "highlight", "R"), ("highlight_L", "highlight", "L"),
    ("lash_lower_R", "lash_lower", "R"), ("lash_lower_L", "lash_lower", "L"),
    ("lash_upper_R", "lash_upper", "R"), ("lash_upper_L", "lash_upper", "L"),
    ("lash_shut_R", "lash_shut", "R"), ("lash_shut_L", "lash_shut", "L"),
    ("lash_smile_R", "lash_smile", "R"), ("lash_smile_L", "lash_smile", "L"),
    ("mouth_inside", "mouth_inside", None), ("mouth_line", "mouth_line", None),
    ("brow_R", "brow", "R"), ("brow_L", "brow", "L"),
    ("hair_side_R", "hair_side", "R"), ("hair_side_L", "hair_side", "L"),
    ("arms_held", "body", None),
    ("hands", "body", None), ("forearm_R", "forearm", "R"), ("forearm_L", "forearm", "L"), ("prop", "prop", None),
    ("hair_front", "hair_front", None), ("ahoge", "ahoge", None),
    ("headwear", "headwear", None),
]
ROLES = {pid: (role, side) for pid, role, side in ORDER}
#: 腕のポーズごとに持てるパーツ。例："sleeve_R@wave"。
POSED = ("hands_back", "sleeve_R", "sleeve_L", "hands", "forearm_R", "forearm_L", "prop")
PAIRS = {"ribbons": "ribbon", "sleeves": "sleeve", "arms": "arm", "brows": "brow", "eye_white": "eye_white", "iris": "iris", "highlight": "highlight",
         "lash_lower": "lash_lower", "lash_upper": "lash_upper", "hair_side": "hair_side"}

#: See-through（Apache-2.0）が PSD に書くレイヤー名。
SEE_THROUGH = {
    "front hair": "hair_front", "back hair": "back_hair", "headwear": "headwear", "face": "face", "irides": "iris",
    "eyebrow": "brows", "eyewhite": "eye_white", "eyelash": "lash_upper", "ears": "ears", "nose": "nose",
    "mouth": "mouth_line", "neck": "neck", "neckwear": "collar", "topwear": "top", "handwear": "arms",
    "bottomwear": "skirt", "legwear": "legs", "footwear": "legs", "tail": "tail",
}


def base_name(pid: str) -> str:
    return pid.split("@", 1)[0]


def pose_of(pid: str) -> Optional[str]:
    return pid.split("@", 1)[1] if "@" in pid else None


def in_order(parts) -> List[str]:
    """奥から手前へ並べたパーツ id。同じパーツの別ポーズは続けて並ぶ。"""
    rank = {pid: i for i, (pid, _, _) in enumerate(ORDER)}
    return sorted(parts, key=lambda pid: rank[base_name(pid)])


def poses_of(parts) -> List[str]:
    """腕のポーズ一覧。待機ポーズが先頭：idle があればそれ、なければ最初に渡されたもの。"""
    return sorted(dict.fromkeys(p for p in map(pose_of, parts) if p), key=lambda name: name != "idle")


def box_of(layer: Layer):
    c = layer.cropped(threshold=64, pad=0)
    return c.box


def fill_behind_face(back: Layer, face: Layer, size) -> Tuple[Layer, int]:
    """後ろ髪にあいた顔型の穴を、周りの髪を暗くした色でふさぐ。

    レイヤーと、埋めたキャンバスピクセル数を返す。髪の下端より下には広げないので、
    短い髪が伸びることはない。"""
    rear = np.asarray(back.on_canvas(size)).copy()
    front = np.asarray(face.on_canvas(size))[..., 3]
    solid = rear[..., 3] > 200
    if solid.sum() < 200:
        return back, 0
    want = cv2.erode((front > 128).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    want[int(np.percentile(np.nonzero(solid)[0], 99)):] = False
    hole = want & ~solid
    missing = int(hole.sum())
    if missing < 30:
        return back, 0
    # 髪の少し内側から色を取る。一番外側は線画なので使わない。
    inner = cv2.erode(solid.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    source = inner if inner.sum() > 200 else solid
    _, label = cv2.distanceTransformWithLabels((~source).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    table = np.zeros((label.max() + 1, 3), np.uint8)
    table[label[source]] = rear[..., :3][source]
    colour = cv2.GaussianBlur(table[label], (0, 0), max(3, size[0] / 60)).astype(np.float32) * 0.78
    grow = cv2.dilate(hole.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    alpha = cv2.GaussianBlur((grow & (want | solid)).astype(np.float32), (0, 0), 1.2)[..., None]
    under = np.dstack([np.clip(colour, 0, 255), alpha * 255]).round().astype(np.uint8)
    out = Image.fromarray(under)
    out.alpha_composite(Image.fromarray(rear))
    return Layer(out, (0, 0, size[0], size[1])), missing


def paint_mouth(line: Layer) -> Layer:
    """閉じた口しかない絵のために、唇の線の色から開いた口を描く。"""
    x, y, w, h = box_of(line)
    a = np.asarray(line.image)
    ink = a[a[..., 3] > 160][:, :3]
    dark = np.median(ink, axis=0) if len(ink) else np.array([110, 50, 60])
    dark = np.minimum(dark, 130)
    W, H = 512, 460
    s = 2
    shape = Image.new("L", (W * s, H * s), 0)
    # 上唇は平ら、下唇は丸く。
    t = np.linspace(0, np.pi, 80)
    lower = [(W * s * (0.5 + 0.46 * np.cos(v)), H * s * (0.1 + 0.84 * np.sin(v) ** 0.8)) for v in t]
    upper = [(W * s * (0.5 - 0.46 * np.cos(v)), H * s * (0.1 - 0.04 * np.sin(v))) for v in t]
    ImageDraw.Draw(shape).polygon(lower + upper, fill=255)
    ring = cv2.erode(np.asarray(shape), np.ones((3, 3), np.uint8), iterations=9 * s)
    mouth = Image.new("RGBA", shape.size, tuple(int(v * 0.72) for v in dark) + (0,))
    mouth.putalpha(shape)
    inside = Image.new("RGBA", shape.size, (128, 44, 58, 0))
    inside.putalpha(Image.fromarray(ring))
    pen_layer = Image.new("RGBA", shape.size, (0, 0, 0, 0))
    pen = ImageDraw.Draw(pen_layer)
    pen.ellipse([W * s * 0.2, H * s * 0.56, W * s * 0.8, H * s * 1.2], fill=(226, 116, 122, 255))
    pen.rounded_rectangle([W * s * 0.16, -H * s * 0.2, W * s * 0.84, H * s * 0.2], 40 * s, fill=(255, 250, 246, 255))
    extra = np.asarray(pen_layer).copy()
    extra[..., 3] = np.minimum(extra[..., 3], ring)
    mouth.alpha_composite(inside)
    mouth.alpha_composite(Image.fromarray(extra))
    mouth = mouth.resize((W, H), Image.Resampling.LANCZOS)
    mw = w * 0.86
    mh = mw * 0.8
    return Layer(mouth, (x + (w - mw) / 2, y + h * 0.35 - mh * 0.08, mw, mh))


def arms_meet(arms: Layer, middle: float) -> bool:
    """腕が体の中央を横切っていれば True（手を重ねている、または前に何か持っている）。

    そのレイヤーを左右に切ると手が裂けるので、1 枚のまま胴体と一緒に動かす。"""
    x, _, w, _ = arms.box
    a = arms.alpha() > 128
    at = (middle - x) / w * a.shape[1]
    reach = max(1.0, a.shape[1] * 0.01)
    band = a[:, int(max(0, at - reach)): int(max(0, at + reach)) + 1]
    return band.size > 0 and bool(band.any(axis=1).sum() > a.any(axis=1).sum() * 0.03)


def lift_hands(arms: Layer, middle: float, reach: float) -> Tuple[Layer, Layer]:
    """（肩と袖、手と持ち物）に分ける。横髪はこの 2 枚の間に垂れる。"""
    a = np.asarray(arms.image).astype(np.float32)
    x, _, w, _ = arms.box
    away = np.abs(x + (np.arange(a.shape[1]) + 0.5) * w / a.shape[1] - middle)
    near = np.clip((reach * 1.06 - away) / (reach * 0.06), 0, 1)[None, :].repeat(a.shape[0], 0)
    # 肩が同じ列に入ることがある。下から 1 行ずつ見て、中央付近から始まる部分、または
    # すでに手前とした部分の続き（外へ傾いた持ち物など）で、列の範囲を出ないものを手前にする。
    solid = cv2.erode((a[..., 3] > 200).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    chosen = np.zeros(solid.shape, np.float32)
    for row in range(solid.shape[0] - 1, -1, -1):
        below = chosen[min(row + 1, solid.shape[0] - 1)]
        edge = np.flatnonzero(np.diff(np.r_[False, solid[row], False].astype(np.int8)))
        for start, stop in zip(edge[::2], edge[1::2]):
            held = away[start:stop].max() < reach and (below[start:stop] > 0).any()
            chosen[row, start:stop] = 1 if held or away[start:stop].min() < reach * 0.6 else -1
    if (chosen < 0).any() and (chosen > 0).any():
        _, zone = cv2.distanceTransformWithLabels((chosen == 0).astype(np.uint8), cv2.DIST_L2, 5,
                                                  labelType=cv2.DIST_LABEL_PIXEL)
        owner = np.zeros(zone.max() + 1, np.float32)
        owner[zone[chosen != 0]] = chosen[chosen != 0]
        near = near * cv2.GaussianBlur((owner[zone] > 0).astype(np.float32), (0, 0), 1.5)
    front, rear = a.copy(), a.copy()
    front[..., 3] *= near
    # 不透明な部分は下にも残し、切れ目が開かないようにする。光は二重に描かない。
    rear[..., 3] = np.where(a[..., 3] > 242, a[..., 3], a[..., 3] * (1 - near))
    made = [Layer(Image.fromarray(v.round().astype(np.uint8)), arms.box) for v in (rear, front)]
    return made[0], made[1]


def drop_skin(layer: Layer, face: Layer, size) -> Layer:
    """小さな部品のうち、下の肌を繰り返しているだけのピクセルを薄くする。

    モデルは鼻や口を肌ごと返しがちで、動かすとその縁がすぐ見えてしまう。"""
    x, y, w, h = layer.box
    full = np.asarray(face.on_canvas(size)).astype(np.float32)
    x0, y0 = int(max(0, x)), int(max(0, y))
    x1, y1 = int(min(size[0], x + w + 1)), int(min(size[1], y + h + 1))
    around = full[y0:y1, x0:x1]
    around = around[around[..., 3] > 200][:, :3]
    if len(around) < 20:
        return layer
    a = np.asarray(layer.image).astype(np.float32)
    gx = (np.arange(a.shape[1]) + 0.5) * w / a.shape[1] + x - 0.5
    gy = (np.arange(a.shape[0]) + 0.5) * h / a.shape[0] + y - 0.5
    under = cv2.remap(full[..., :3], *[v.astype(np.float32) for v in np.meshgrid(gx, gy)], cv2.INTER_LINEAR,
                      borderMode=cv2.BORDER_REPLICATE)
    distance = np.abs(a[..., :3] - under).max(axis=2)
    a[..., 3] *= np.clip((distance - 12) / 14, 0, 1)
    return Layer(Image.fromarray(a.round().astype(np.uint8)), layer.box)


def without(layer: Layer, others: List[Layer], size) -> Layer:
    """`others` がすでに示している部分を `layer` から除き、上端につながらない残りかすも消す。

    モデルは、袖に触れているリボンや裾まで一緒に返すことが多い。"""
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
        good = (stats[:, cv2.CC_STAT_AREA] > 300) & (drawn > 0.12 * stats[:, cv2.CC_STAT_AREA])
        good[0] = False
        same |= good[zone].astype(np.uint8)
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
    return _scaled_alpha(layer, mask)


def as_drawn(layer: Layer, drawing: Image.Image, size, over: Optional[Layer] = None) -> Layer:
    """手前のレイヤーのうち、絵に実際に見えているピクセルだけを残し、隠れた延長部分を落とす。

    `over`：持ち物。その下と光の中では色が判断材料にならないので、ピクセルを残す。"""
    mine = np.asarray(layer.on_canvas(size)).astype(np.float32)
    gap = np.abs(mine[..., :3] - np.asarray(drawing.convert("RGB")).astype(np.float32)).max(axis=2)
    solid = mine[..., 3] > 200
    if over is not None:
        gap[np.asarray(over.on_canvas(size))[..., 3] > 6] = 0
    shown = ((cv2.blur(np.where(solid, gap, 0).astype(np.float32), (5, 5)) < 20) & solid).astype(np.uint8)
    shown = cv2.morphologyEx(shown, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    shown = cv2.morphologyEx(shown, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
    count, zone, stats, _ = cv2.connectedComponentsWithStats(shown)
    area = stats[:, cv2.CC_STAT_AREA].copy()
    area[0] = 0
    shown = (area > 0.25 * area.max())[zone].astype(np.uint8) if count > 1 else shown
    if shown.sum() < 0.3 * solid.sum():
        return layer  # まったく一致しない場合：切れ端になるより、手を丸ごと残す
    mask = cv2.GaussianBlur(cv2.dilate(shown, np.ones((5, 5), np.uint8)).astype(np.float32), (0, 0), 0.8)
    return _scaled_alpha(layer, mask)


def _scaled_alpha(layer: Layer, mask: np.ndarray) -> Layer:
    """全キャンバスサイズのマスクをアルファに掛ける。"""
    x, y, w, h = layer.box
    a = np.asarray(layer.image).astype(np.float32)
    gx = (np.arange(a.shape[1]) + 0.5) * w / a.shape[1] + x - 0.5
    gy = (np.arange(a.shape[0]) + 0.5) * h / a.shape[0] + y - 0.5
    a[..., 3] *= np.clip(cv2.remap(mask, *[v.astype(np.float32) for v in np.meshgrid(gx, gy)], cv2.INTER_LINEAR), 0, 1)
    return Layer(Image.fromarray(a.round().astype(np.uint8)), layer.box)


def to_parts(raw: Dict[str, Layer], size, log=print, drawings: Optional[Dict[str, Image.Image]] = None) -> Dict[str, Layer]:
    """左右対を分け、鼻と口を分け、後ろ髪を補修し、口の中を加える。

    `drawings`：腕のポーズごとの元絵。見えている範囲に手を切り詰めるのに使う。"""
    raw = {k: v for k, v in raw.items() if not v.is_empty()}
    unknown = {base_name(k) for k in raw} - set(ROLES) - set(PAIRS) - {"nose_mouth"}
    if unknown:
        raise ValueError(f"Unknown layer names: {', '.join(sorted(unknown))}")
    if "face" not in raw:
        raise ValueError("There is no face layer")
    fx, _, fw, _ = box_of(raw["face"])
    middle = fx + fw / 2
    if "eye_white" in raw:
        ex, _, ew, _ = box_of(raw["eye_white"])
        if ew > fw * 0.4:
            middle = ex + ew / 2
    parts: Dict[str, Layer] = {}
    if poses_of(raw):
        raw.pop("arms", None)  # どのポーズも自分の分を持っている
        for name in list(raw):
            part, drawing = base_name(name), (drawings or {}).get(pose_of(name))
            if drawing is not None and (part == "hands" or part.startswith("forearm")):
                if part == "hands":  # 腕全体を袖の下に残し、袖口が動いても肌が見えるようにする
                    raw[f"hands_back@{pose_of(name)}"] = raw[name]
                raw[name] = as_drawn(raw[name], drawing, size, raw.get(f"prop@{pose_of(name)}"))
    for name, layer in raw.items():
        name, pose = base_name(name), f"@{pose_of(name)}" if pose_of(name) else ""
        if name == "nose_mouth":
            layer = drop_skin(layer, raw["face"], size)
            nose, mouth = split_rows(layer)
            if nose is not None:
                parts["nose"] = nose
            parts["mouth_line"] = mouth
        elif name == "arms" and arms_meet(layer, middle):
            parts["arms_front"], parts["arms_held"] = lift_hands(layer, middle, fw * 0.5)
            log("[arms] the hands meet in front of the body: kept whole, following the torso")
        elif name in PAIRS:
            for side, half in zip("RL", split_sides(layer, middle)):
                if name == "sleeves" and not half.is_empty():
                    half = without(half, [raw[k] for k in ("ribbons", "skirt_back") if k in raw], size)
                if not half.is_empty():
                    parts[f"{PAIRS[name]}_{side}{pose}"] = half
        else:
            parts[name + pose] = layer
    if "back_hair" in parts:
        parts["back_hair"], filled = fill_behind_face(parts["back_hair"], parts["face"], size)
        if filled:
            log(f"[repair] closed {filled} transparent pixels in the back hair behind the face")
    if "mouth_line" in parts and "mouth_inside" not in parts:
        parts["mouth_inside"] = paint_mouth(parts["mouth_line"])
        log("[repair] painted a mouth interior (none was supplied)")
    poses = poses_of(parts)
    ready = {pid: parts[pid].cropped() for pid in in_order(parts)}
    # 描画順にかかわらず、待機ポーズを先頭に保つ。
    return dict(sorted(ready.items(), key=lambda kv: poses.index(pose_of(kv[0])) if pose_of(kv[0]) else -1))


def read_psd(path) -> Tuple[Dict[str, Layer], Tuple[int, int]]:
    """PSD のレイヤーを読む。パーツ名、または See-through のタグ（-l / -r や番号付きも可）を使う。"""
    try:
        from psd_tools import PSDImage
    except ImportError:
        raise RuntimeError("import-psd needs psd-tools: pip install psd-tools") from None
    import re
    psd = PSDImage.open(path)
    grouped: Dict[str, List[Layer]] = {}
    skipped = []
    for item in psd.descendants():
        if item.is_group() or item.width < 1 or item.height < 1:
            continue
        label = item.name.strip().lower()
        base = re.sub(r"([-_ ](l|r|left|right|\d+))+$", "", label)
        name = item.name if item.name in ROLES or item.name in PAIRS else SEE_THROUGH.get(base)
        picture = item.composite()
        if name is None or picture is None:
            skipped.append(item.name)
            continue
        grouped.setdefault(name, []).append(
            Layer(picture.convert("RGBA"), (item.left, item.top, item.width, item.height)))
    if skipped:
        print(f"[psd] ignored layers: {', '.join(skipped)}")
    return {k: merge(v) for k, v in grouped.items()}, psd.size
