"""パーツを計測して rig.json を書く。"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Dict

import numpy as np
from PIL import Image

from .layers import Layer
from .parts import ROLES, base_name, box_of, in_order, pose_of, poses_of

#: キャンバス 1 ピクセルあたり残す価値のあるテクスチャ密度。エンジンの描画は最大 2 倍。
MAX_DENSITY = 3.0
MAX_TEXTURE = 2048

CHAINS = {
    "hair_front": {"segments": [{"hz": 2.3, "damping": 0.42}], "inertia": 0.16, "gravity": 0.35, "breeze": 0.006},
    "hair_side": {"segments": [{"hz": 1.6, "damping": 0.34}, {"hz": 1.35, "damping": 0.3}],
                  "inertia": 0.2, "gravity": 0.75, "breeze": 0.01},
    "back_hair": {"segments": [{"hz": 1.25, "damping": 0.4}, {"hz": 1.05, "damping": 0.34}, {"hz": 0.95, "damping": 0.3}],
                  "inertia": 0.16, "gravity": 0.6, "breeze": 0.008},
    "ahoge": {"segments": [{"hz": 2.8, "damping": 0.16}], "inertia": 0.5, "gravity": 0.0, "breeze": 0.02},
    "skirt": {"segments": [{"hz": 1.4, "damping": 0.45}], "inertia": 0.2, "gravity": 0.3, "breeze": 0.004},
    "collar": {"segments": [{"hz": 1.8, "damping": 0.3}], "inertia": 0.25, "gravity": 0.5, "breeze": 0.004},
    "drape": {"segments": [{"hz": 0.95, "damping": 0.42}, {"hz": 0.85, "damping": 0.36}], "inertia": 0.12,
               "gravity": 0.4, "breeze": 0.028, "ripple": {"size": 0.13, "waves": 1.0, "speed": 3}},
    "skirt_back": {"segments": [{"hz": 0.85, "damping": 0.45}, {"hz": 0.75, "damping": 0.4}], "inertia": 0.1,
                   "gravity": 0.1, "breeze": 0.022, "ripple": {"size": 0.2, "waves": 0.9, "speed": 3}},
    "skirt_front": {"segments": [{"hz": 0.85, "damping": 0.45}, {"hz": 0.75, "damping": 0.4}], "inertia": 0.1,
                    "gravity": 0.1, "breeze": 0.018, "ripple": {"size": 0.09, "waves": 0.6, "speed": 3}},
    "tail": {"segments": [{"hz": 0.9, "damping": 0.35}, {"hz": 0.8, "damping": 0.3}, {"hz": 0.75, "damping": 0.26}],
             "inertia": 0.3, "gravity": 0.3, "breeze": 0.05},
}
#: 長い後ろ髪は、先のほうがゆるく波打つ。
LONG_HAIR = {"breeze": 0.018, "ripple": {"size": 0.07, "waves": 0.9, "speed": 3}}
#: 手に触れない袖とリボン。腕のポーズの袖は袖口が手首に沿うので、"drape" のまま小さく揺らす。
FREE_CLOTH = {"breeze": 0.03, "ripple": {"size": 0.24, "waves": 1.0, "speed": 3}}
#: 隣り合うパーツは、そよ風の違う時点から始める。
PHASE = {"hair_side_R": 0.05, "hair_side_L": 0.12, "back_hair": 0.18, "drape_R": 0.1, "drape_L": 0.4,
         "skirt_back": 0.3, "skirt_front": 0.34}


def _r(values):
    return [round(float(v), 2) for v in values]


def measure(parts: Dict[str, Layer], size) -> dict:
    """ピクセルから体の構造を求める：頭、あご、首の付け根、腰、目の開き、口。"""
    w, h = size
    fx, fy, fw, fh = box_of(parts["face"])
    # 耳が顔につながっていることがあるので、頬の高さの行から顔の幅を読む。
    a = np.asarray(parts["face"].on_canvas(size))[..., 3] > 128
    rows = np.nonzero(a.any(axis=1))[0]
    chin_y = float(rows[-1])
    tip = np.nonzero(a[max(0, rows[-1] - 3)])[0]
    chin_x = float(tip.mean()) if len(tip) else fx + fw / 2
    centre_x = fx + fw / 2
    head = {"center": _r((centre_x, fy + fh * 0.48)), "radius": _r((fw * 0.52, fh * 0.56))}

    body = next((parts[k] for k in ("neck", "body", "top") if k in parts), None)
    neck_y = chin_y + fh * 0.2
    torso_bottom = float(h)
    if body is not None:
        b = np.asarray(body.on_canvas(size))[..., 3] > 128
        x0, x1 = int(max(0, centre_x - fw * 1.6)), int(min(w, centre_x + fw * 1.6))
        width = b[:, x0:x1].sum(axis=1).astype(float)
        start, stop = int(chin_y), int(min(h - 1, chin_y + fh * 0.6))
        column = width[start:stop]
        if len(column) > 4 and column.max() > 0:
            slim = column[: max(2, len(column) // 3)]
            slim = slim[slim > 0]
            if len(slim):
                wide = np.nonzero(column > 1.6 * slim.min())[0]
                if len(wide):
                    neck_y = start + float(np.clip(wide[0], fh * 0.05, fh * 0.4))
                elif "neck" in parts:
                    neck_y = box_of(parts["neck"])[1] + box_of(parts["neck"])[3] * 0.8
        torso_bottom = max(sum(box_of(parts[k])[1::2]) for k in ("neck", "body", "top", "skirt", "legs") if k in parts)
    hips_y = min(torso_bottom, neck_y + fh * 2.4)

    eyes = {}
    for side in "LR":
        white = parts.get(f"eye_white_{side}")
        if white is not None:
            x, y, ew, eh = box_of(white)
            eyes[side] = {"center": _r((x + ew / 2, y + eh / 2)), "half": _r((ew / 2, eh / 2))}
    if "mouth_line" in parts:
        x, y, mw, mh = box_of(parts["mouth_line"])
        mouth = {"center": _r((x + mw / 2, y + mh / 2)), "half": _r((mw / 2, max(1, mh / 2)))}
    else:
        mouth = {"center": _r((centre_x, chin_y - fh * 0.17)), "half": _r((fw * 0.1, 3))}
    return {"head": head, "chin": _r((chin_x, chin_y)), "neck": _r((chin_x, neck_y)),
            "hips": _r((chin_x, hips_y)), "eyes": eyes, "mouth": mouth}


def forearm_axis(layer: Layer):
    """上げた前腕の (ひじ, 手首)：一番下の端と、指先へ向かって 60% の点。"""
    c = layer.cropped(threshold=64, pad=0)
    ys, xs = np.nonzero(c.alpha() > 128)
    x, y, w, h = c.box
    p = np.stack([x + (xs + 0.5) * w / c.image.width, y + (ys + 0.5) * h / c.image.height], 1)
    elbow, tip = p[p[:, 1] >= np.percentile(p[:, 1], 94)].mean(0), p[p[:, 1] <= np.percentile(p[:, 1], 6)].mean(0)
    return _r(elbow), _r(elbow + (tip - elbow) * 0.55)


def shoulder(layer: Layer, side: str):
    """腕の上端の、胴体側。"""
    c = layer.cropped(threshold=64, pad=0)
    a = c.alpha() > 128
    rows = np.nonzero(a.any(axis=1))[0]
    band = a[rows[0]: rows[0] + max(2, int(len(rows) * 0.1))]
    xs = np.nonzero(band)[1]
    x, y, w, h = c.box
    k = w / c.image.width
    # キャラクターの左腕は見る人の右側にあるので、胴体は x の小さい側。
    at = np.percentile(xs, 35 if side == "L" else 65)
    return _r((x + at * k, y + h * 0.06))


def clear_parts(out: Path, names) -> None:
    """前回の実行で作られ、今回は使わないかもしれないパーツを消す。"""
    (out / "parts").mkdir(parents=True, exist_ok=True)
    for old in (out / "parts").iterdir():
        if old.suffix in (".png", ".webp") and old.stem.split("-")[0] in names:
            old.unlink()


def save_texture(layer: Layer, out: Path, pid: str, method: int = 6) -> str:
    """パーツの絵を保存し、rig.json からの相対パスを返す。"""
    image, file = layer.image, f"parts/{pid.replace('@', '-')}.webp"
    k = min(1.0, MAX_DENSITY * layer.box[2] / image.width, MAX_TEXTURE / max(image.size))
    if k < 0.98:
        image = image.resize((max(1, round(image.width * k)), max(1, round(image.height * k))),
                             Image.Resampling.LANCZOS)
    # 色は非可逆、アルファは正確に。PNG の約 1/10 で、WebGL2 対応ブラウザーならどれでも読める。
    image.save(out / file, quality=93, alpha_quality=100, method=method)
    return file


def compare(drawn: Image.Image, flat: Image.Image, path) -> float:
    """元絵と重ね直した絵を並べて保存し、キャラクターの上の平均の色の差を返す。"""
    a = np.asarray(flat).astype(np.float32)
    solid = a[..., 3] > 250
    diff = np.abs(a[..., :3] - np.asarray(drawn).astype(np.float32)).mean(axis=2)
    pair = Image.new("RGB", (flat.width * 2, flat.height), (236, 236, 236))
    pair.paste(drawn, (0, 0))
    pair.paste(flat, (flat.width, 0), flat)
    pair.thumbnail((1800, 1800))
    pair.save(path, quality=90)
    return float(diff[solid].mean())


def write_rig(parts: Dict[str, Layer], size, out, name: str) -> dict:
    out = Path(out)
    clear_parts(out, ROLES)
    anchors = measure(parts, size)
    entries, chains = [], {}
    drapes = {}
    for side in "RL":
        hung = [v for k, v in parts.items() if base_name(k) in (f"sleeve_{side}", f"ribbon_{side}")]
        if hung:
            boxes, below = [box_of(v) for v in hung], [v.hang for v in hung if v.hang is not None]
            drapes[side] = max(below) if below else min(b[1] for b in boxes), max(b[1] + b[3] for b in boxes)
    for pid in in_order(parts):
        layer, base = parts[pid], base_name(pid)
        role, side = ROLES[base]
        entry = {"id": pid, "role": role, "file": save_texture(layer, out, pid), "rect": _r(layer.box)}
        if side:
            entry["side"] = side
        if pose_of(pid):
            entry["pose"] = [pose_of(pid)]
        if role == "forearm":
            entry["pivot"], entry["tip"] = forearm_axis(layer)
        if role in ("iris", "highlight") and f"eye_white_{side}" in parts:
            entry["clip"] = f"eye_white_{side}"
        if role == "brow":
            entry["showThrough"] = 0.55
        if role in ("lash_upper", "lash_shut", "lash_smile"):
            entry["showThrough"] = 0.25
        if role in ("eye_white", "iris", "highlight", "lash_upper", "lash_lower") and f"lash_shut_{side}" in parts:
            entry["swap"] = True
        if role == "arm":
            entry["pivot"] = shoulder(layer, side)
        kind = "drape" if base[:-2] in ("sleeve", "ribbon") else base
        if role == "arm" and layer.hang is not None:
            kind, entry["mesh"] = "drape", [24, 34]
        chain = next((c for c in (kind, base[:-2] if side else base, role) if c in CHAINS), None)
        if chain:
            x, y, w, h = layer.box
            if role in ("back_hair", "hair_side"):
                # 髪は頭に固定され、耳の高さあたりから揺れ始める。
                top = max(y, anchors["head"]["center"][1]) if role == "back_hair" else y + h * 0.1
                entry["pivot"] = _r((x + w / 2, min(top, y + h * 0.6)))
            elif role == "ahoge":
                entry["pivot"] = _r((x + w / 2, y + h))
            elif role == "arm":
                pass  # 肩から揺れる
            elif kind == "drape":
                # 同じ側の袖とリボンは根元と長さを共有する。別々に揺れると隙間が開く。
                top, bottom = drapes[side]
                entry["pivot"], entry["reach"] = _r((x + w / 2, top)), round(float(bottom - top), 2)
            elif layer.hang is not None:
                entry["pivot"] = _r((x + w / 2, layer.hang))
            elif role == "hair_front":
                entry["pivot"] = _r((x + w / 2, y + h * 0.35))
            entry["chain"] = f"{chain}_{side}" if side else chain
            chains[entry["chain"]] = dict(CHAINS[chain])
            if kind == "drape" and not any(k.startswith("sleeve_") and pose_of(k) for k in parts):
                chains[entry["chain"]].update(FREE_CLOTH)
            if role == "back_hair" and y + h - entry["pivot"][1] > 1.5 * box_of(parts["face"])[3]:
                chains[entry["chain"]].update(LONG_HAIR)
            if entry["chain"] in PHASE:
                chains[entry["chain"]]["phase"] = PHASE[entry["chain"]]
        entries.append(entry)
    rig = {"version": 1, "name": name, "canvas": list(size), "anchors": anchors, "parts": entries, "physics": chains}
    if poses_of(parts):
        rig["poses"] = poses_of(parts)
    (out / "rig.json").write_text(json.dumps(rig, ensure_ascii=False, indent=1), encoding="utf-8")
    return rig


def restack(parts: Dict[str, Layer], size, pose=None) -> Image.Image:
    """1 つの腕ポーズを 1 枚の絵にする。エンジンと同じく、開いた口は隠しておく。"""
    pose = pose or next(iter(poses_of(parts)), None)
    out = Image.new("RGBA", tuple(size), (0, 0, 0, 0))
    for pid in in_order(parts):
        if not pid.startswith(("mouth_inside", "lash_shut", "lash_smile")) and pose_of(pid) in (None, pose):
            out.alpha_composite(parts[pid].on_canvas(size))
    return out
