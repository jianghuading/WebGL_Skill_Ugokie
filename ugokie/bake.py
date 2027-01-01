"""格闘キャラクターの全動作を、ゲームが毎フレームそのまま描ける三角形に焼き込む。

動きの計算は engine/bake.mjs が行う。ここではテクスチャを 1 枚にまとめ、結果を保存し、確認用の絵を描く。"""
from __future__ import annotations

import base64
import json
import shutil
import struct
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw

from .layers import font, load_rgba

ROOT = Path(__file__).resolve().parent.parent
ENGINE = ROOT / "engine" / "bake.mjs"
PACKER = ROOT / "godot" / "pack_clip.gd"
#: 出力 1 単位あたりのテクスチャの細かさ。全画面の戦闘でもぼやけず、縮小してもちらつかない。
DENSITY = 2.5
GAP = 4
FX = 128


@dataclass
class Frame:
    xy: np.ndarray      # (V, 2) 原点は足もと、y は上
    uv: np.ndarray      # (V, 2) 0..1、v は下向き
    color: np.ndarray   # (V, 4) uint8
    index: np.ndarray   # (I,) uint16


@dataclass
class Action:
    name: str
    seconds: float
    loop: bool
    hits: List[float]
    frames: List[Frame]


# ── テクスチャ ────────────────────────────────────────────────────────────────

def pack(sizes: Sequence[Tuple[int, int]], width: int, height: int) -> Optional[List[Tuple[int, int]]]:
    """長方形を、置ける一番低い所へ順に詰める。入りきらなければ None。"""
    floor = np.zeros(width, np.int32)
    spots: List[Tuple[int, int]] = [(0, 0)] * len(sizes)
    for i in sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0])):
        w, h = sizes[i]
        if w > width:
            return None
        top = np.lib.stride_tricks.sliding_window_view(floor, w).max(axis=1)
        x = int(top.argmin())
        if top[x] + h > height:
            return None
        spots[i] = x, int(top[x])
        floor[x: x + w] = top[x] + h
    return spots


def layout(sizes: Dict[str, Tuple[float, float]], limit: int, scale: float, fx: int):
    """全パーツと効果用の升が `limit` 四方に入る最大の倍率と、その中で面積が最小の置き方。"""
    for _ in range(200):
        cells = [(max(2, round(w * scale)) + GAP, max(2, round(h * scale)) + GAP) for w, h in sizes.values()] + [(fx + GAP, fx + GAP)]
        found = []
        for width in sorted({min(limit, v) for v in (256, 384, 512, 768, 1024, 1536, 2048, limit)}):
            spots = pack(cells, width, limit)
            if spots:
                height = -(-max(y + h for (_, y), (_, h) in zip(spots, cells)) // 4) * 4
                found.append((width * height, max(width, height), (width, min(limit, height)), spots))
        if found:
            _, _, size, spots = min(found)
            rects = [(x + GAP // 2, y + GAP // 2, w - GAP, h - GAP) for (x, y), (w, h) in zip(spots, cells)]
            return size, dict(zip(sizes, rects)), rects[-1]
        scale *= 0.96
    raise ValueError(f"The parts do not fit into a texture of {limit} px")


def bleed(image: np.ndarray) -> np.ndarray:
    """透明な所にも縁の色を広げる。補間で背景の黒がにじまないようにする。"""
    solid = image[..., 3] > 8
    if solid.any() and not solid.all():
        _, label = cv2.distanceTransformWithLabels((~solid).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        table = np.zeros((label.max() + 1, 3), np.uint8)
        table[label[solid]] = image[solid][:, :3]
        image[..., :3] = np.where(solid[..., None], image[..., :3], table[label])
    return image


def build_atlas(images: Dict[str, Image.Image], rects, size) -> np.ndarray:
    atlas = np.zeros((size[1], size[0], 4), np.uint8)
    for name, (x, y, w, h) in rects.items():
        atlas[y: y + h, x: x + w] = np.asarray(images[name].resize((w, h), Image.Resampling.LANCZOS))
    return bleed(atlas)


def coverage(image: Image.Image, rect) -> dict:
    """絵のある升だけをメッシュにするための、4 ピクセルごとの有無。"""
    a = np.asarray(image)[..., 3] > 8
    cols, rows = (int(np.clip(round(v / 4), 1, n)) for v, n in zip(rect[2:], (a.shape[1], a.shape[0])))
    a = np.maximum.reduceat(a, np.arange(rows) * a.shape[0] // rows, axis=0)
    a = np.maximum.reduceat(a, np.arange(cols) * a.shape[1] // cols, axis=1)
    return {"size": [cols, rows], "data": base64.b64encode(a.astype(np.uint8).tobytes()).decode()}


def standing(bones: dict) -> float:
    """足裏から頭頂までの、まっすぐ立ったときのおよその高さ（キャンバスのピクセル）。"""
    length = lambda name: float(np.hypot(*np.subtract(bones[name]["tip"], bones[name]["at"])))
    return length("thigh_N") + length("shin_N") + length("torso") + length("hips") + length("head") + 0.4 * length("foot_N")


# ── engine/bake.mjs とのやり取り ──────────────────────────────────────────────

def run(command, what: str, timeout: int = 600) -> str:
    try:
        done = subprocess.run([str(c) for c in command], capture_output=True, timeout=timeout)
    except FileNotFoundError:
        raise RuntimeError(f"{command[0]} was not found") from None
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"{what} did not finish within {timeout} s") from None
    out, err = (v.decode("utf-8", "replace") for v in (done.stdout, done.stderr))
    if done.returncode:
        lines = [line for line in (err.strip() or out.strip()).splitlines() if line.strip()]
        raise RuntimeError(f"{what} failed: " + ("\n".join(lines[-6:]) or f"exit code {done.returncode}"))
    return out + err


def evaluate(request: dict) -> Tuple[dict, List[Action], np.ndarray]:
    """全動作を計算させ、(ヘッダー, 動作の一覧, 効果用のアルファ) を返す。"""
    node = shutil.which("node")
    if not node:
        raise RuntimeError("bake needs Node.js 22.18 or newer: node was not found")
    with tempfile.TemporaryDirectory() as folder:
        ask, answer = Path(folder) / "request.json", Path(folder) / "out.bin"
        ask.write_text(json.dumps(request), encoding="utf-8")
        run([node, "--no-warnings", ENGINE, ask, answer], "engine/bake.mjs")
        return parse(answer.read_bytes())


def parse(data: bytes):
    if data[:4] != b"UGBK":
        raise RuntimeError("engine/bake.mjs wrote something that is not a bake")
    size = struct.unpack_from("<I", data, 4)[0]
    header = json.loads(data[8: 8 + size])
    actions = []
    for name, a in header["actions"].items():
        frames = []
        for offset, v, i in a["frames"]:
            at = 8 + size + offset
            frames.append(Frame(np.frombuffer(data, "<f4", v * 2, at).reshape(v, 2),
                                np.frombuffer(data, "<f4", v * 2, at + v * 8).reshape(v, 2),
                                np.frombuffer(data, np.uint8, v * 4, at + v * 16).reshape(v, 4),
                                np.frombuffer(data, "<u2", i, at + v * 20)))
        actions.append(Action(name, a["seconds"], a["loop"], a["hits"], frames))
    fx = header.pop("fx")
    alpha = np.frombuffer(base64.b64decode(fx["alpha"]), np.uint8).reshape(fx["size"][1], fx["size"][0])
    return header, actions, alpha


def write_mesh(path: Path, actions: List[Action]) -> None:
    """Name.mesh：b"UGMS"、uint32 見出しの長さ、見出し（JSON）、データ。すべてリトルエンディアン。

    見出しは {動作名: [[データ内の位置, 頂点数, 添字数], ...]}。1 フレームは
    float32 xy[V][2]、float32 uv[V][2]、uint8 rgba[V][4]、uint16 添字[I]（4 の倍数まで 0 で埋める）。"""
    table, blocks, at = {}, [], 0
    for action in actions:
        table[action.name] = []
        for f in action.frames:
            block = f.xy.astype("<f4").tobytes() + f.uv.astype("<f4").tobytes() + f.color.tobytes() + f.index.astype("<u2").tobytes()
            block += b"\0" * (-len(block) % 4)
            table[action.name].append([at, len(f.xy), len(f.index)])
            blocks.append(block)
            at += len(block)
    head = json.dumps(table, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    path.write_bytes(b"UGMS" + struct.pack("<I", len(head)) + head + b"".join(blocks))


# ── ブラウザーなしの確認用の描画 ──────────────────────────────────────────────

class Painter:
    """焼き込んだ三角形を、ゲームと同じ順に、同じ混ぜ方で描く。`fx` は効果用の升。"""

    def __init__(self, atlas: np.ndarray, scale: float, density: float, fx=(0, 0, 0, 0)):
        self.full = atlas.astype(np.float32)
        self.full[..., :3] *= self.full[..., 3:] / 255
        # 縮めて描くときは、先にテクスチャを縮めておかないと粒が荒れる。
        self.k = min(1.0, scale / density)
        self.small = cv2.resize(self.full, None, fx=self.k, fy=self.k, interpolation=cv2.INTER_AREA) if self.k < 1 else self.full
        self.scale, self.fx = scale, fx

    @staticmethod
    def sample(texture: np.ndarray, at: np.ndarray) -> np.ndarray:
        """乗算済みの色を、ピクセル座標 `at` で補間して読む。"""
        wide = 8192  # cv2.remap は 1 行に並べられる数に限りがある
        grid = np.zeros((len(at) // wide + 1, wide, 2), np.float32)
        grid.reshape(-1, 2)[: len(at)] = at - 0.5
        return cv2.remap(texture, grid, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).reshape(-1, 4)[: len(at)]

    def draw(self, canvas: np.ndarray, frame: Frame, x: float, y: float) -> None:
        """`canvas`（float32 RGB）の (x, y) に足もとの原点を置いて描く。"""
        tris = frame.index.reshape(-1, 3).astype(np.int64)
        p = np.stack([frame.xy[:, 0] * self.scale + x, y - frame.xy[:, 1] * self.scale], 1).astype(np.float64)[tris]
        area = (p[:, 1, 0] - p[:, 0, 0]) * (p[:, 2, 1] - p[:, 0, 1]) - (p[:, 1, 1] - p[:, 0, 1]) * (p[:, 2, 0] - p[:, 0, 0])
        limit = np.array([canvas.shape[1], canvas.shape[0]])
        low = np.maximum(np.floor(p.min(axis=1)), 0).astype(np.int64)
        size = np.minimum(np.ceil(p.max(axis=1)), limit).astype(np.int64) - low
        keep = (np.abs(area) > 1e-6) & (size > 0).all(axis=1)
        if not keep.any():
            return
        tris, p, low, size = tris[keep], p[keep], low[keep], size[keep]
        # 各三角形を囲む升のピクセルを全部並べ、中心が三角形の中にあるものだけを残す。
        count = size[:, 0] * size[:, 1]
        owner = np.repeat(np.arange(len(tris)), count)
        order = np.arange(len(owner)) - np.repeat(np.cumsum(count) - count, count)
        px, py = low[owner, 0] + order % size[owner, 0], low[owner, 1] + order // size[owner, 0]
        inverse = np.linalg.inv(np.concatenate([p, np.ones((len(p), 3, 1))], axis=2))
        # 中心が辺にちょうど載ると、隣り合う三角形の両方か、どちらでもない側に入る。わずかにずらして避ける。
        centre = np.stack([px + 0.50013, py + 0.50027, np.ones(len(px))], 1)
        share = np.einsum("ni,nij->nj", centre, inverse[owner])
        inside = (share >= 0).all(axis=1)
        owner, share, spot = owner[inside], share[inside], (py * canvas.shape[1] + px)[inside]
        if not len(owner):
            return
        mix = lambda values: np.einsum("nj,njk->nk", share, values[tris[owner]].astype(np.float64))
        uv, tint = mix(frame.uv) * self.full.shape[1::-1], mix(frame.color / 255.0).astype(np.float32)
        fx = self.fx
        effect = (uv[:, 0] >= fx[0]) & (uv[:, 0] <= fx[0] + fx[2]) & (uv[:, 1] >= fx[1]) & (uv[:, 1] <= fx[1] + fx[3])
        pixel = np.empty((len(uv), 4), np.float32)
        pixel[effect] = self.sample(self.full, uv[effect])
        pixel[~effect] = self.sample(self.small, uv[~effect] * self.k)
        # 同じピクセルに重なったかけらを、奥から 1 枚ずつ混ぜる。
        rank = np.argsort(spot, kind="stable")
        first = np.r_[True, np.diff(spot[rank]) != 0]
        depth = np.arange(len(rank)) - np.maximum.accumulate(np.where(first, np.arange(len(rank)), 0))
        flat = canvas.reshape(-1, 3)  # canvas は連続した配列なので、書き込みはそのまま届く
        for level in range(int(depth.max()) + 1):
            now = rank[depth == level]
            flat[spot[now]] = flat[spot[now]] * (1 - pixel[now, 3:] / 255 * tint[now, 3:]) + pixel[now, :3] * tint[now, :3] * tint[now, 3:]


DARK, FLOOR = (30, 32, 40), (92, 98, 116)


def bounds(frames: Sequence[Frame]) -> np.ndarray:
    """全フレームが入る範囲 [x0, y0, x1, y1]。消えかけの頂点は数えない。"""
    boxes = []
    for f in frames:
        seen = f.xy[f.color[:, 3] > 12]
        if len(seen):
            boxes.append((*seen.min(0), *seen.max(0)))
    if not boxes:
        return np.array([-1.0, 0.0, 1.0, 1.0])
    b = np.array(boxes)
    return np.array([*b[:, :2].min(0), *b[:, 2:].max(0)])


def grid(painter: Painter, rows, columns: int, tight: bool = False, width: int = 2560) -> Image.Image:
    """`rows`：(見出し, [(フレーム, ラベル, 命中か), ...]) の並び。すべて同じ縮尺で、`width` を超えたら折り返す。

    `tight`：左右の余白を 1 枚ごとに詰める。地面の印が足もとの原点なので、移動した距離は読み取れる。"""
    pages, k, title, foot = [], painter.scale, 26, 18
    for caption, cells in rows:
        whole = bounds([c[0] for c in cells])
        boxes = [bounds([c[0]]) for c in cells]
        if not tight:
            boxes = [np.array([whole[0], own[1], whole[2], own[3]]) for own in boxes]
        lines, x = [[]], 0
        for cell, box in zip(cells, boxes):
            w = max(70, int(np.ceil((box[2] - box[0]) * k)) + 16)
            if lines[-1] and (x + w > width or len(lines[-1]) >= columns):
                lines.append([])
                x = 0
            lines[-1].append((cell, box, x, w))
            x += w
        spans = [(max(c[1][3] for c in line), min(0.0, *(c[1][1] for c in line))) for line in lines]
        heights = [int(np.ceil((high - low) * k)) + 16 for high, low in spans]
        page = np.full((title + sum(heights) + foot * len(lines), max(line[-1][2] + line[-1][3] for line in lines), 3), DARK, np.float32)
        marks, top = [], title
        for line, (high, _), h in zip(lines, spans, heights):
            ground = 8 + high * k
            for (frame, label, hit), box, x, w in line:
                cell = page[top: top + h, x: x + w].copy()
                cv2.line(cell, (3, round(ground)), (w - 4, round(ground)), FLOOR, 1)
                zero = round(8 - box[0] * k)
                cv2.line(cell, (zero, round(ground)), (zero, round(ground) + 5), FLOOR, 2)
                painter.draw(cell, frame, 8 - box[0] * k, ground)
                page[top: top + h, x: x + w] = cell
                marks.append((x + 5, top + h, label, (255, 186, 90) if hit else (150, 156, 172)))
            top += h + foot
        image = Image.fromarray(np.clip(page, 0, 255).round().astype(np.uint8))
        pen, small, large = ImageDraw.Draw(image), font(12), font(17)
        pen.text((6, 3), caption, fill=(232, 236, 246), font=large)
        for x, y, label, ink in marks:
            pen.text((x, y), label, fill=ink, font=small)
        pages.append(image)
    sheet = Image.new("RGB", (max(p.width for p in pages), sum(p.height + 6 for p in pages)), DARK)
    y = 0
    for page in pages:
        sheet.paste(page, (0, y))
        y += page.height + 6
    return sheet


def moments(action: Action, fps: float, count: int):
    """動作を代表する約 `count` 枚と、命中の瞬間すべて。"""
    last = len(action.frames) - 1
    hits = {min(last, round(t * fps)) for t in action.hits}
    even = np.linspace(0, len(action.frames) if action.loop else last, count, endpoint=not action.loop).round().astype(int)
    chosen = sorted(hits | {int(i) for i in even if i in (0, last) or all(abs(i - h) > 1 for h in hits)})
    return [(action.frames[i], f"{i / fps:.2f}s" + (" HIT" if i in hits else ""), i in hits) for i in chosen]


def caption(a: Action) -> str:
    return f"{a.name}   {a.seconds:.3g} s, {len(a.frames)} frames" + (", loop" if a.loop else "") + \
        (f", hits {' '.join(f'{t:g}' for t in a.hits)}" if a.hits else "")


def preview_sheet(actions, painter: Painter, fps) -> Image.Image:
    return grid(painter, [(caption(a), moments(a, fps, 7 if a.loop else 11)) for a in actions], 20, tight=True)


def strip_sheet(action: Action, painter: Painter, fps, every=1) -> Image.Image:
    hits = {round(t * fps) for t in action.hits}
    cells = [(f, f"{i}  {i / fps:.2f}s" + (" HIT" if i in hits else ""), i in hits)
             for i, f in enumerate(action.frames) if i % every == 0 or i in hits]
    return grid(painter, [(caption(action), cells)], 8, width=3000)


# ── Godot ─────────────────────────────────────────────────────────────────────

def to_godot(out: Path, name: str, godot, project, script: str, log=print) -> Path:
    """Name.mesh と Name.png を、`script` を使った 1 つの Resource にまとめる。"""
    project = Path(project).resolve()
    target = (out / f"{name}.res").resolve()
    inside = project in target.parents
    base = [godot, "--headless", "--path", project]
    if inside:
        run([*base, "--import"], "Godot import")  # まだ取り込まれていない png は load() できない
    text = run([*base, "--script", PACKER, "--", (out / f"{name}.mesh").resolve(), (out / f"{name}.png").resolve(), target, script],
               "godot/pack_clip.gd")
    if "[packed]" not in text or not target.is_file():
        lines = [line for line in text.splitlines() if "ERROR" in line or "error" in line] or text.splitlines()
        raise RuntimeError("godot/pack_clip.gd failed: " + "\n".join(lines[-6:]))
    log(f"[godot] {target}" + ("" if inside else " (outside the project: the texture is stored inside the file)"))
    return target


def bake(rig_path, out, name=None, height=280.0, fps=30.0, texture=2048, actions=None, preview=None, strips=(), every=1,
         godot=None, project=None, script=None, log=print) -> dict:
    rig_path, out = Path(rig_path), Path(out)
    if not rig_path.is_file():
        raise ValueError(f"No such file: {rig_path}")
    rig = json.loads(rig_path.read_text(encoding="utf-8"))
    if "skeleton" not in rig:
        raise ValueError(f"{rig_path} has no skeleton: bake is for fighters made with import-fighter")
    if not height > 0 or not fps > 0 or not 256 <= texture <= 8192 or every < 1:
        raise ValueError("--height, --fps and --every must be positive, --texture 256 to 8192")
    if (godot or project or script) and not (godot and project and script):
        raise ValueError("--godot, --project and --script go together")
    if godot and not (Path(project) / "project.godot").is_file():
        raise ValueError(f"No project.godot in {project}")
    if godot and not (Path(godot).is_file() or shutil.which(str(godot))):
        raise ValueError(f"No such Godot program: {godot}")
    name = name or rig["name"]
    if not name or any(c in '<>:"/\\|?*' for c in name):
        raise ValueError(f"--name cannot be a file name: {name!r}")

    images, sizes = {}, {}
    for part in rig["parts"]:
        file = rig_path.parent / part["file"]
        if not file.is_file():
            raise ValueError(f"rig.json names a missing file: {file}")
        images[part["id"]], sizes[part["id"]] = load_rgba(file), part["rect"][2:]
    unit = height / standing(rig["skeleton"]["bones"])
    fx = FX if texture >= 512 else FX // 2
    size, rects, patch = layout(sizes, texture, min(DENSITY * unit, max(i.width / sizes[k][0] for k, i in images.items())), fx)
    request = {"rig": rig, "fps": fps, "height": height,
               "atlas": {"size": list(size), "parts": {k: list(v) for k, v in rects.items()}, "fx": list(patch)},
               "masks": {p["id"]: coverage(images[p["id"]], p["rect"]) for p in rig["parts"]}}
    if actions:
        request["actions"] = list(actions)
    header, made, effects = evaluate(request)
    unknown = [a for a in strips if a not in header["actions"]]
    if unknown:
        raise ValueError(f"No action {', '.join(unknown)}. This fighter has: {', '.join(header['actions'])}")

    atlas = build_atlas(images, rects, size)
    x, y, w, h = patch
    pad = GAP // 2
    atlas[max(0, y - pad): y + h + pad, max(0, x - pad): x + w + pad] = (255, 255, 255, 0)
    atlas[y: y + h, x: x + w, 3] = effects if effects.shape == (h, w) else cv2.resize(effects, (w, h), interpolation=cv2.INTER_AREA)
    out.mkdir(parents=True, exist_ok=True)
    Image.fromarray(atlas).save(out / f"{name}.png", optimize=True)
    write_mesh(out / f"{name}.mesh", made)
    info = {"name": name, "style": header["style"], "height": height, "fps": fps, "texture": f"{name}.png", "size": list(size),
            "actions": {a.name: {"frames": len(a.frames), "seconds": a.seconds, "loop": a.loop, "hits": a.hits} for a in made}}
    (out / f"{name}.json").write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding="utf-8")
    counts = [len(f.xy) for a in made for f in a.frames]
    log(f"[done] {len(made)} actions, {len(counts)} frames, {int(np.median(counts))} vertices per frame (at most {max(counts)}), "
        f"texture {size[0]}x{size[1]} -> {out / name}.png .mesh .json")

    density = rects[rig["parts"][0]["id"]][2] / sizes[rig["parts"][0]["id"]][0] / header["scale"]
    if preview:
        Path(preview).parent.mkdir(parents=True, exist_ok=True)
        preview_sheet(made, Painter(atlas, 0.62, density, patch), fps).save(preview, quality=90)
        log(f"[next] look at {preview}")
    for action in made:
        if action.name in strips:
            path = out / f"{name}-{action.name}.jpg"
            strip_sheet(action, Painter(atlas, 1.1, density, patch), fps, every).save(path, quality=90)
            log(f"[next] look at {path}")
    if godot:
        to_godot(out, name, godot, project, script, log)
    return info
