"""格闘キャラクター：レイヤーを読み、骨格を求めて rig.json を書く。

レイヤー名の _N は見る人に近い側、_F は遠い側の手足。"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw

from .joints import Shape, blade, cloth_axis, limb, unit
from .layers import Layer, contact_sheet, font, load_rgba
from .parts import box_of
from .rig import _r, clear_parts, compare, save_texture
from .split import flatten

#: 描画順（奥から手前へ）：レイヤー名 → (role, 曲がる骨の列)
LAYERS: Dict[str, Tuple[str, List[str]]] = {
    "tail": ("tail", ["hips"]),
    "hair_back": ("back_hair", ["head"]),
    "arm_F": ("arm", ["upper_F", "lower_F", "hand_F"]),
    "weapon_F": ("weapon", ["weapon_F"]),
    "leg_F": ("leg", ["thigh_F", "shin_F", "foot_F"]),
    "leg_N": ("leg", ["thigh_N", "shin_N", "foot_N"]),
    "skirt": ("skirt", ["hips"]),
    "torso": ("torso", ["hips", "torso"]),
    "weapon_sheathed": ("weapon", ["hips", "torso"]),
    "weapon_N": ("weapon", ["weapon_N"]),
    "arm_N": ("arm", ["upper_N", "lower_N", "hand_N"]),
    "arm_N@draw": ("arm", ["upper_N", "lower_N", "hand_N"]),
    "cape": ("cape", ["torso"]),
    "head": ("head", ["head"]),
    "eyes_shut": ("eyes_shut", ["head"]),
    "mouth_open": ("mouth_open", ["head"]),
}
REQUIRED = ("torso", "head", "leg_N", "leg_F")
PARENT = {"hips": None, "torso": "hips", "head": "torso", "upper": "torso", "lower": "upper", "hand": "lower",
          "weapon": "hand", "thigh": "hips", "shin": "thigh", "foot": "shin"}
#: 揺れる布と髪。先へ行くほど遅い節にして、尾の先を鞭のように遅らせる。
CHAINS = {
    "tail": {"segments": [{"hz": 2.2, "damping": 0.4}, {"hz": 1.8, "damping": 0.34}, {"hz": 1.5, "damping": 0.3}],
             "inertia": 0.3, "gravity": 0.15},
    "hair_back": {"segments": [{"hz": 2.4, "damping": 0.42}, {"hz": 2.0, "damping": 0.36}], "inertia": 0.2, "gravity": 0.5},
    "cape": {"segments": [{"hz": 2.3, "damping": 0.46}, {"hz": 1.9, "damping": 0.4}], "inertia": 0.16, "gravity": 0.35},
    "skirt": {"segments": [{"hz": 2.0, "damping": 0.48}, {"hz": 1.7, "damping": 0.42}], "inertia": 0.16, "gravity": 0.4},
}
GLOW = "#dcebff"


def read_layers(folder, log=print) -> Tuple[Dict[str, Layer], Tuple[int, int]]:
    """フォルダーの PNG を読み、足りない物や形の合わない物を、名前を挙げて断る。"""
    folder = Path(folder)
    if not folder.is_dir():
        raise ValueError(f"No such folder: {folder}")
    layers, size = {}, None
    for path in sorted(folder.glob("*.png")):
        if path.stem not in LAYERS:
            log(f"[skip] {path.name}: not a fighter layer name")
            continue
        image = load_rgba(path)
        size = size or image.size
        if image.size != size:
            raise ValueError(f"{path.name} is {image.size}, expected {size}: every PNG must be full canvas")
        layer = Layer(image, (0, 0, *size))
        if layer.is_empty(threshold=110, minimum=30):
            log(f"[skip] {path.name}: nothing is drawn in it")
            continue
        if (layer.alpha() > 110).mean() > 0.97:
            raise ValueError(f"{path.name} has no transparent background")
        layers[path.stem] = layer
    missing = [name for name in REQUIRED if name not in layers]
    if missing:
        raise ValueError(f"A fighter needs {', '.join(REQUIRED)}; missing in {folder}: {', '.join(missing)}")
    for name, needs in (("weapon_N", "arm_N"), ("weapon_F", "arm_F"), ("arm_N@draw", "arm_N"), ("weapon_sheathed", "weapon_N")):
        if name in layers and needs not in layers:
            log(f"[skip] {name}: it is of no use without {needs}")
            del layers[name]
    return {name: layers[name] for name in LAYERS if name in layers}, size


class Given:
    """人が指定した関節。測った値より優先し、使われなかった名前を後で知らせる。

    `kept`：前回から覚えている名前。そのレイヤーがなくなっていても誤りとはしない。"""

    def __init__(self, values: dict, kept=()):
        self.values, self.known, self.kept = {}, [], set(kept)
        for name, value in values.items():
            single = name in ("ground", "origin")
            ok = isinstance(value, (int, float)) if single else (
                isinstance(value, (list, tuple)) and len(value) == 2 and all(isinstance(v, (int, float)) for v in value))
            if isinstance(value, bool) or not ok:
                raise ValueError(f'joints.json: "{name}" must be ' + ("a number" if single else "[x, y] in canvas pixels"))
            self.values[name] = float(value) if single else np.array(value, float)

    def __call__(self, name: str, measured):
        self.known.append(name)
        return self.values.get(name, measured)

    def unknown(self):
        return [name for name in self.values if name not in self.known and name not in self.kept]


def load_given(path) -> dict:
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        raise ValueError(f"No such file: {path}") from None
    except json.JSONDecodeError as e:
        raise ValueError(f"{path} is not valid JSON: {e}") from None
    if not isinstance(data, dict):
        raise ValueError(f'{path} must be an object such as {{"lower_N": [412, 530]}}')
    return data


def skull(shape: Shape):
    """耳やアホ毛を除いた頭の (中心, 半径, 頭頂)。身長はこの頭頂までで測る。"""
    ys, xs = np.nonzero(shape.mask)
    width = max(3, int(min(np.ptp(xs), np.ptp(ys)) * 0.45)) | 1
    edge = cv2.copyMakeBorder(shape.mask, width, width, width, width, cv2.BORDER_CONSTANT)
    round_part = cv2.morphologyEx(edge, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (width, width)))
    ys, xs = np.nonzero(round_part[width:-width, width:-width])
    if not len(ys):
        ys, xs = np.nonzero(shape.mask)
    top = xs[ys <= ys.min() + max(1, np.ptp(ys) * 0.03)]
    centre = shape.canvas([(xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2])
    radius = np.array([np.ptp(xs) + 1, np.ptp(ys) + 1]) / 2 / shape.k
    return centre, radius, shape.canvas([top.mean(), ys.min()])


def neck_base(torso: Shape, head, hips) -> np.ndarray:
    """頭の中から腰へたどり、細い首が肩へ広がり始める所。"""
    line = torso.path(head, hips)
    wide = np.array([torso.radius(p) for p in line])
    body = float(np.median(wide[len(wide) // 4:]))
    start = int(np.argmax(wide >= body * 0.55))
    return line[min(start, len(line) // 3)]


def look_left(layers, shapes, chains, head, hips, style) -> bool:
    """顔の向き。四つんばいなら頭が腰より前にある。立ち姿はつま先・目鼻・尾の多数決。"""
    if style == "beast":
        return bool(head[0] < hips[0])
    votes = [np.sign(c[3][0] - c[2][0]) * min(1.0, abs(unit(c[3] - c[2])[0]) * 2) for k, c in chains.items() if k.startswith("leg")]
    votes += [2 * np.sign(shapes[k].points.mean(0)[0] - head[0]) for k in ("eyes_shut", "mouth_open") if k in layers]
    if "tail" in layers:
        votes.append(np.sign(hips[0] - shapes["tail"].points.mean(0)[0]))
    return sum(votes) <= 0


def carry(p, a, b, to_a, to_b):
    """線分 a→b に固定された点 p が、線分が to_a→to_b へ移ったときに来る所（回転と一様な拡大）。"""
    c = lambda v: complex(*v)
    z = c(to_a) + (c(to_b) - c(to_a)) / (c(b) - c(a)) * (c(p) - c(a))
    return np.array([z.real, z.imag])


def measure(layers: Dict[str, Layer], size, given: Given, style=None, facing=None, log=print) -> dict:
    shapes = {k: Shape(v, size, solid=not k.startswith(("weapon", "eyes", "mouth"))) for k, v in layers.items()}
    cover = lambda *names: np.bitwise_or.reduce([shapes[n].mask for n in names if n in shapes])
    centre, radius, crown = skull(shapes["head"])
    torso = shapes["torso"]
    near_head = torso.points[((torso.points - centre) ** 2).sum(1).argmin()]

    def chain(part, names, prefix="", flip=None):
        """1 本の手足を測る。`flip(a, b)` は a が先端側なら True。"""
        shape = shapes[part]
        a, b = shape.ends()
        if flip(a, b):
            a, b = b, a
        kind = part[:3]
        joints = limb(shape, a, b, kind, None if prefix else cover("torso", "cape" if kind == "arm" else "skirt"))
        keys = [*names, f"{names[-1]}.tip"]
        return [given(prefix + key, at) for key, at in zip(keys, joints)]

    chains = {}
    for side in "NF":
        chains[f"leg_{side}"] = chain(f"leg_{side}", LAYERS[f"leg_{side}"][1], flip=lambda a, b: a[1] > b[1])
        if f"arm_{side}" in shapes:
            reach = lambda p: np.hypot(*(p - near_head))
            chains[f"arm_{side}"] = chain(f"arm_{side}", LAYERS[f"arm_{side}"][1], flip=lambda a, b: reach(a) > reach(b))

    sole = [np.percentile(shapes[f"leg_{s}"].points[:, 1], 99.7) for s in "NF"]
    ground = float(given("ground", max(sole)))
    hands = [shapes[k].points[:, 1].max() for k in ("arm_N", "arm_F") if k in shapes]
    top = shapes["head"].points[:, 1].min()
    if style is None:
        style = "beast" if hands and max(hands) > ground - 0.12 * (ground - top) else "upright"
    hips = given("hips", (chains["leg_N"][0] + chains["leg_F"][0]) / 2)
    neck = given("head", neck_base(torso, near_head, hips))
    waist = given("torso", waist_of(torso, hips, neck))
    left = facing == "left" if facing else look_left(layers, shapes, chains, centre, hips, style)
    bones = {}

    def bone(name, at, tip, side=""):
        parent = PARENT[name]
        bones[name + side] = {"at": _r(at), "tip": _r(tip), "parent": parent and (parent if parent in ("hips", "torso") else parent + side)}

    bone("hips", hips, waist)
    bone("torso", waist, neck)
    bone("head", neck, given("head.tip", crown))
    for part, joints in chains.items():
        for name, at, tip in zip(LAYERS[part][1], joints, joints[1:]):
            bone(name[:-2], at, tip, name[-2:])

    rest = {}
    if "arm_N@draw" in shapes:
        rest["arm_N@draw"] = drawn_arm(shapes, chain, chains["arm_N"], layers, size, given)
    palm = lambda c, u: c[2] + (c[3] - c[2]) * u
    for side in "NF":
        part = f"weapon_{side}"
        if part not in shapes:
            continue
        arm = chains[f"arm_{side}"]
        if side == "F" or "weapon_sheathed" not in shapes:
            grip, point = blade(shapes[part], palm(arm, 0.6))
            bone("weapon", given(part, grip), given(f"{part}.tip", point), f"_{side}")
            continue
        # 抜いた刃は別の絵から来る。その絵の手との位置関係を保ったまま、今の手に持たせる。
        hand = rest.get("arm_N@draw", {}).get("hand_N")
        grip, point = blade(shapes[part], hand and np.array(hand["fist"]))
        own = {"at": given(f"{part}.{part}", grip), "tip": given(f"{part}.{part}.tip", point)}
        if hand:
            held = hand["at"], hand["tip"]
        else:  # 握った手の絵がなければ、手のひらの中で刃を前へ向ける
            ahead = np.array([-1.0 if left else 1.0, 0.0])
            turn = [palm(arm, 0.5), palm(arm, 0.5) + ahead * np.hypot(*(own["tip"] - own["at"]))]
            held = [carry(p, turn[0], turn[1], own["at"], own["tip"]) for p in arm[2:]]
        held = [given(f"{part}.hand_N", held[0]), given(f"{part}.hand_N.tip", held[1])]
        rest[part] = {part: {k: _r(v) for k, v in own.items()}, "hand_N": {"at": _r(held[0]), "tip": _r(held[1])}}
        bone("weapon", *(given(k, carry(v, *held, *arm[2:])) for k, v in ((part, own["at"]), (f"{part}.tip", own["tip"]))), "_N")
    for bones_of in rest.values():
        for joints in bones_of.values():
            joints.pop("fist", None)

    axes = {}
    if "tail" in shapes:
        tail = shapes["tail"]
        root = min(tail.ends(), key=lambda p: np.hypot(*(p - hips)))
        tip = tail.point(root)
        line = tail.path(root, tip)
        axes["tail"] = line[tail.inset(line)], tip
    # 四つんばいのマントは背中に載っているので、真下へは垂れない。
    for part, pivot, hang in (("hair_back", centre, 1.0), ("cape", neck, 0.35 if style == "beast" else 1.5), ("skirt", hips, 1.0)):
        if part in shapes:
            axes[part] = pivot, cloth_axis(shapes[part], pivot, hang)
    axes = {k: (_r(given(f"{k}.pivot", a)), _r(given(f"{k}.tip", b))) for k, (a, b) in axes.items()}

    stand = [(c[2][0] + c[3][0]) / 2 for k, c in chains.items() if k.startswith("leg") or style == "beast"]
    away = unit(neck - centre)
    mouth = shapes["mouth_open"].points if "mouth_open" in shapes else centre + away * radius * 0.6
    mouth = np.atleast_2d(mouth)
    skeleton = {"style": style, "facing": "left" if left else "right", "ground": round(ground, 2),
                "origin": round(float(given("origin", np.mean(stand))), 2), "bones": bones}
    anchors = {"head": {"center": _r(centre), "radius": _r(radius)}, "chin": _r(centre + away * radius), "neck": _r(neck),
               "hips": _r(hips), "eyes": {}, "mouth": {"center": _r(mouth.mean(0)), "half": _r(np.maximum(np.ptp(mouth, axis=0) / 2, 3))}}
    doubts(bones, rest, log)
    return {"skeleton": skeleton, "anchors": anchors, "rest": rest, "axes": axes}


def waist_of(torso: Shape, hips, neck) -> np.ndarray:
    """腰と首を結ぶ線の 3 割の所を、胴の幅の中央へ寄せる。背が反っていても骨が体の中を通る。"""
    at = hips + (neck - hips) * 0.28
    u = unit(neck - hips)
    side = np.array([-u[1], u[0]])
    near = torso.points[np.abs((torso.points - at) @ u) < np.hypot(*(neck - hips)) * 0.05]
    if len(near) < 4:
        return at
    lo, hi = np.percentile((near - at) @ side, (2, 98))
    return at + side * (lo + hi) / 2 * 0.7  # 鞘やポーチが片側へ張り出すので、中央まで寄せきらない


def drawn_arm(shapes, chain, arm, layers, size, given) -> dict:
    """柄を握った腕の関節。別の絵から来るので、胴との位置ではなく手の色と刃で向きを決める。"""
    if "weapon_N" in shapes:
        blade_points = shapes["weapon_N"].points
        reach = lambda p: np.hypot(*(blade_points - p).T).min()
    else:
        colour = lambda name, at: patch_colour(layers[name].on_canvas(size), at, 0.02 * max(size))
        skin = colour("arm_N", arm[3])
        reach = lambda p: np.abs(colour("arm_N@draw", p) - skin).sum()
    joints = chain("arm_N@draw", LAYERS["arm_N"][1], "arm_N@draw.", lambda a, b: reach(a) < reach(b))
    length = lambda c, i: float(np.hypot(*(c[i + 1] - c[i])))
    fist = joints[2] + (joints[3] - joints[2]) * 0.55
    # 体の大きさはそろえてある前提。骨の長さの差はエンジンが拡大で埋めるので、絵の都合の差はここで消す。
    if "arm_N@draw.hand_N.tip" not in given.values:  # 握りこぶしは開いた手より短い
        joints[3] = joints[2] + unit(joints[3] - joints[2]) * length(arm, 2)
    if "arm_N@draw.upper_N" not in given.values and length(joints, 0) < 0.85 * length(arm, 0):  # 肩がマントに隠れていた
        joints[0] = joints[1] + unit(joints[0] - joints[1]) * length(arm, 0)
    out = {name: {"at": _r(a), "tip": _r(b)} for name, a, b in zip(LAYERS["arm_N"][1], joints, joints[1:])}
    out["hand_N"]["fist"] = fist
    return out


def patch_colour(image: Image.Image, at, reach: float) -> np.ndarray:
    a = np.asarray(image).astype(np.float32)
    ys, xs = np.ogrid[: a.shape[0], : a.shape[1]]
    near = ((xs - at[0]) ** 2 + (ys - at[1]) ** 2 < reach ** 2) & (a[..., 3] > 200)
    return a[near][:, :3].mean(0) if near.any() else np.full(3, -999.0)


def doubts(bones, rest, log) -> None:
    """左右で長さが大きく違う骨は、測り間違いのことが多い。"""
    length = lambda b: float(np.hypot(*np.subtract(b["tip"], b["at"])))
    for name in ("upper", "lower", "thigh", "shin"):
        pair = [length(bones[f"{name}_{s}"]) for s in "NF" if f"{name}_{s}" in bones]
        if len(pair) == 2 and max(pair) > 1.6 * min(pair):
            log(f"[check] {name}_N is {pair[0]:.0f} px long and {name}_F {pair[1]:.0f}: look at joints.jpg")
    for part, joints in rest.items():
        for name, bone in joints.items():
            k = length(bones[name]) / max(1e-6, length(bone))
            if not 1 / 1.35 < k < 1.35:
                log(f"[check] {part}: {name} is drawn {1 / k:.2f} times as long as in the main picture and will be scaled to fit")


def stack(layers: Dict[str, Layer], size) -> Image.Image:
    """待機の見た目どおりに重ねる。差し替え用の目と口、抜いた後の腕と刃は入れない。"""
    hidden = {"eyes_shut", "mouth_open", "arm_N@draw"} | ({"weapon_N"} if "weapon_sheathed" in layers else set())
    out = Image.new("RGBA", tuple(size), (0, 0, 0, 0))
    for name, layer in layers.items():
        if name not in hidden:
            out.alpha_composite(layer.on_canvas(size))
    return out


def write_fighter(layers: Dict[str, Layer], size, out, name: str, given: Optional[Given] = None, style=None, facing=None, log=print) -> dict:
    out, given = Path(out), given or Given({})
    found = measure(layers, size, given, style, facing, log)
    if given.unknown():
        raise ValueError(f"joints.json: unknown {', '.join(given.unknown())}. This fighter has: {', '.join(given.known)}")
    clear_parts(out, LAYERS)
    entries, chains = [], {}
    for pid, layer in layers.items():
        role, bones = LAYERS[pid]
        layer = layer.cropped()
        entry = {"id": pid, "role": role, "file": save_texture(layer, out, pid, method=4), "rect": _r(layer.box), "bones": bones}
        if pid in found["rest"]:
            entry["rest"] = found["rest"][pid]
        if pid in found["axes"]:
            entry["pivot"], entry["tip"] = found["axes"][pid]
            entry["chain"], chains[pid] = pid, CHAINS[pid]
        entries.append(entry)
    rig = {"version": 1, "name": name, "canvas": list(size), "anchors": found["anchors"], "skeleton": found["skeleton"],
           "palette": {"glow": GLOW}, "parts": entries, "physics": chains}
    (out / "rig.json").write_text(json.dumps(rig, ensure_ascii=False, indent=1), encoding="utf-8")
    return rig


INKS = {"N": (255, 84, 54), "F": (40, 150, 255), "": (24, 190, 96)}


def draw_joints(picture: Image.Image, bones: Dict[str, dict], axes=None, area=None, tall=1600) -> Image.Image:
    """絵の `area`（x, y, 幅, 高さ）に骨と名前を描く。名前は joints.json でそのまま使える。"""
    corner, extent = np.array((area or (0, 0, *picture.size))[:2], float), (area or (0, 0, *picture.size))[2:]
    k = min(1600 / extent[0], tall / extent[1], 3.0)
    image = picture.convert("RGB").resize([max(1, round(v * k)) for v in extent], Image.Resampling.LANCZOS,
                                          box=(*corner, *(corner + extent)))
    image = Image.blend(image, Image.new("RGB", image.size, "white"), 0.35)
    pen, letters = ImageDraw.Draw(image), font(17)
    marks = {}

    def mark(at, name, ink):
        """同じ所に重なる関節は、親の側の名前だけを書く。"""
        if all(np.hypot(at[0] - x, at[1] - y) > 1 for x, y in marks):
            marks[tuple(at)] = name, ink

    ends = []
    for name, bone in bones.items():
        ink = INKS.get(name[-1] if name[-2:-1] == "_" else "", INKS[""])
        a, b = ((np.array(bone[key], float) - corner) * k for key in ("at", "tip"))
        side = np.array([-(b - a)[1], (b - a)[0]]) * 0.06
        pen.polygon([tuple(a), tuple(a + (b - a) * 0.15 + side), tuple(b), tuple(a + (b - a) * 0.15 - side)], outline=ink, width=3)
        mark(a, name, ink)
        ends.append((b, f"{name}.tip", ink))
    for end in ends:
        mark(*end)
    violet = (200, 60, 220)
    for name, axis in (axes or {}).items():
        a, b = ((np.array(v, float) - corner) * k for v in axis)
        pen.line([tuple(a), tuple(b)], fill=violet, width=2)
        mark(a, f"{name}.pivot", violet)
        mark(b, f"{name}.tip", violet)
    placed = [(x - 7, y - 7, x + 7, y + 7) for x, y in marks]
    for (x, y), (name, ink) in marks.items():
        w, h = pen.textlength(name, font=letters) + 8, 22
        spots = [(x + dx * (12 + far) - (w if dx < 0 else 0 if dx else w / 2), y + dy * (12 + far) - (h if dy < 0 else 0 if dy else h / 2))
                 for far in range(0, 160, 12) for dx, dy in ((1, 0), (-1, 0), (1, 1), (-1, 1), (1, -1), (-1, -1), (0, 1), (0, -1))]
        inside = lambda s: 0 <= s[0] <= image.width - w and 0 <= s[1] <= image.height - h
        clear = lambda s: all(s[0] + w < p[0] or s[0] > p[2] or s[1] + h < p[1] or s[1] > p[3] for p in placed)
        at = next((s for s in spots if inside(s) and clear(s)), spots[0])
        placed.append((*at, at[0] + w, at[1] + h))
        pen.line([(x, y), (min(max(x, at[0]), at[0] + w), min(max(y, at[1]), at[1] + h))], fill=ink, width=1)
        pen.rectangle([*at, at[0] + w, at[1] + h], fill="white", outline=ink)
        pen.text((at[0] + 4, at[1] + 1), name, fill="black", font=letters)
        pen.ellipse([x - 5, y - 5, x + 5, y + 5], fill=ink, outline="white")
    return image


def joints_picture(rig: dict, layers: Dict[str, Layer], size, source: Image.Image) -> Image.Image:
    """骨格の確認用の絵。別の絵から来た腕と刃は、右に並べて描く。"""
    axes = {p["id"]: (p["pivot"], p["tip"]) for p in rig["parts"] if "chain" in p}
    rests = {p["id"]: p["rest"] for p in rig["parts"] if "rest" in p}
    skeleton = rig["skeleton"]
    ground = Image.new("RGB", tuple(size))
    ground.paste(source, (0, 0))
    pen, thick = ImageDraw.Draw(ground), max(2, round(max(size) / 700))
    pen.line([(0, skeleton["ground"]), (size[0], skeleton["ground"])], fill=(90, 90, 90), width=thick)
    pen.line([(skeleton["origin"], skeleton["ground"] + s * 12 * thick) for s in (-1, 1)], fill=(90, 90, 90), width=2 * thick)
    pictures = [draw_joints(ground, {k: v for k, v in skeleton["bones"].items() if k not in rests}, axes)]
    if rests:
        flat = Image.new("RGBA", tuple(size), (216, 222, 228, 255))
        for name in rests:
            flat.alpha_composite(layers[name].on_canvas(size))
        # 刃の側の手は、腕の側の手と同じ所にあるので描かない。
        bones = {f"{name}.{bone}": v for name, own in rests.items() for bone, v in own.items()
                 if name != "weapon_N" or bone == name or "arm_N@draw" not in rests}
        boxes = [box_of(layers[name]) for name in rests]
        x0, y0 = (max(0, min(b[i] for b in boxes) - max(size) * 0.06) for i in (0, 1))
        x1, y1 = (min(size[i], max(b[i] + b[i + 2] for b in boxes) + max(size) * 0.06) for i in (0, 1))
        pictures.append(draw_joints(flat, bones, area=(x0, y0, x1 - x0, y1 - y0), tall=pictures[0].height))
    sheet = Image.new("RGB", (sum(p.width for p in pictures), max(p.height for p in pictures)), "white")
    for i, p in enumerate(pictures):
        sheet.paste(p, (sum(q.width for q in pictures[:i]), 0))
    return sheet


def import_fighter(folder, out, name=None, source=None, joints=None, style=None, facing=None, log=print) -> dict:
    out = Path(out)
    layers, size = read_layers(folder, log)
    kept = out / "joints.json"
    old, new = load_given(kept) if kept.is_file() else {}, load_given(joints) if joints else {}
    given = {k: v for k, v in {**old, **new}.items() if v is not None}  # null で測った値に戻す
    drawn = None
    if source is not None:
        if not Path(source).is_file():
            raise ValueError(f"No such picture: {source}")
        drawn = flatten(source)
        if drawn.size != tuple(size):
            drawn = drawn.resize(tuple(size), Image.Resampling.LANCZOS)
    rig = write_fighter(layers, size, out, name or Path(folder).name, Given(given, set(old) - set(new)), style, facing, log)
    if given:
        kept.write_text(json.dumps(given, ensure_ascii=False, indent=1), encoding="utf-8")
    elif kept.is_file():
        kept.unlink()
    flat = stack(layers, size)
    flat.save(out / "restack.png")
    contact_sheet([(k, v.cropped().image) for k, v in layers.items()], out / "contact.jpg")
    if drawn is None:
        drawn = Image.new("RGB", tuple(size), (216, 222, 228))
        drawn.paste(flat, (0, 0), flat)
    else:
        difference = compare(drawn, flat, out / "compare.jpg")
        log(f"[check] mean colour difference on the character: {difference:.1f} / 255 (under ~8 is close)")
    joints_picture(rig, layers, size, drawn).save(out / "joints.jpg", quality=90)
    return rig
