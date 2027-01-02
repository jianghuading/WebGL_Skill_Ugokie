"""1 枚絵 → 位置のそろったパーツ。全身、頭、目の 3 回で分ける。"""
from __future__ import annotations

import hashlib
import io
import json
import os
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence

import cv2
import numpy as np
from PIL import Image

from . import matte, mend, order
from .align import align_all
from .layers import Layer, contact_sheet, load_rgba, merge, premultiply
from .providers import Provider, ProviderError


@dataclass(frozen=True)
class Slot:
    name: str
    describe: str
    #: 2 回に分けて頼むとき、手前の組に入るもの。
    over: bool = False


@dataclass(frozen=True)
class ArmPose:
    name: str
    image: object  # パス
    #: 手を振る前腕の側。キャラクター自身から見た左右。
    raised: Optional[str] = None
    #: 手に持つ物の説明。単独で動かしたいときに書く。
    prop: Optional[str] = None


PASSES = {
    "figure": [
        Slot("background", "the plain background only, with the character removed"),
        Slot("back_hair", "all hair that hangs behind the face, neck and shoulders, painted as one closed shape: "
                          "continue it as shaded inner hair behind the whole face, with no face-shaped hole"),
        Slot("body", "neck, torso, clothing and legs without arms or head; the neck continues up behind the jaw "
                     "and the clothing is complete where hair or arms covered it"),
        Slot("arms", "both arms with sleeves, hands and anything they hold, complete up to the shoulder joint", True),
        Slot("head", "the complete head: face, ears, all facial features, bangs and side hair", True),
        Slot("headwear", "hats, hair ornaments, horns or animal ears worn on the head; empty if there are none", True),
    ],
    "head": [
        Slot("context", "everything that is not listed below"),
        Slot("face", "bare face and ears only: smooth complete skin with no eyes, eyebrows, nose, mouth or hair, "
                     "forehead painted up to the hairline"),
        Slot("nose_mouth", "the nose and the mouth only"),
        Slot("brows", "both eyebrows only, complete where bangs cover them"),
        Slot("hair_side", "the locks of hair that hang in front of the ears on both sides, complete up to their roots"),
        Slot("hair_front", "the bangs and the hair on top of the head only"),
    ],
    "eyes": [
        Slot("context", "bare skin with the eyes, lashes, eyebrows and hair painted over"),
        Slot("eye_white", "both eye whites only, each a complete shape under the iris and lashes, without outline"),
        Slot("iris", "both irises with pupils only, each a complete round disc including what the eyelids cover, "
                     "with iris colour instead of the white reflections"),
        Slot("highlight", "only the white reflections on the irises"),
        Slot("lash_lower", "only the lower lash lines and lower eye outlines"),
        Slot("lash_upper", "only the upper lash lines with outer lashes and eyelid creases, complete under the bangs"),
    ],
    # 任意：脚を止めたまま、スカートとリボンをなびかせる。
    "cloth": [
        Slot("background", "the plain background only"),
        Slot("skirt_back", "the long rear part of the skirt or coat that hangs behind the legs, complete behind them"),
        Slot("legs", "both legs with stockings and shoes, complete up to the hips"),
        Slot("body", "neck, torso and the front of the dress down to its short front hem, without legs, rear skirt or "
                     "loose ribbons; the hips are covered completely"),
        Slot("ribbons", "only the long loose ribbons, sash ends and scarves that hang away from the body, "
                        "complete up to where they are tied"),
    ],
}


MANNEQUIN = (". It is a dressed mannequin whose arms were taken off: the clothing ends at the shoulder seams, with no sleeve, "
             "no loose sleeve cloth beside the body, no hand and nothing held, and chest and waist are painted whole "
             "where the arms were")


def two_sets(slots: Sequence[Slot]) -> Dict[str, List[Slot]]:
    """奥の組と手前の組。どちらにも「残り全部」の層を置き、余った物が他の層に混ざらないようにする。"""
    under, over = [s for s in slots if not s.over], [s for s in slots if s.over]
    left = "everything that is left over, together in one layer: " + "; ".join(s.describe for s in over)
    return {
        "under": [Slot(s.name, s.describe + MANNEQUIN) if s.name == "body" else s for s in under] + [Slot("rest", left)],
        "over": [Slot("rest", "everything that is not listed below, together in one layer")] + over,
    }


def pose_slots(raised: Optional[str], prop: Optional[str]) -> List[Slot]:
    """1 つの腕ポーズのレイヤー。`raised` は、素肌の前腕を振る側（キャラクターから見た L / R）。"""
    seen = {"R": "left", "L": "right"}  # 見る人から見た位置
    slots = [
        Slot("background", "the plain background only"),
        Slot("figure", "the whole character without sleeves, forearms, hands" + (f" and {prop}" if prop else "") +
                       ": head, hair, dress and legs, complete where the arms covered them"),
        Slot("sleeves", "only both wide sleeves with their inside lining, from the upper arm to the tips, "
                        "complete behind the forearms and hands"),
    ]
    if raised:
        other = seen["L" if raised == "R" else "R"]
        slots += [
            Slot("hands", f"only the lowered bare forearm and hand on the {other} side of the picture with its bracelet"),
            Slot(f"forearm_{raised}", f"only the raised bare forearm and open hand on the {seen[raised]} side of the "
                                      "picture with its bracelet, complete down to the elbow"),
        ]
    else:
        slots.append(Slot("hands", "only both bare forearms and hands with their bracelets, exactly as they are visible"))
    if prop:
        slots.append(Slot("prop", f"only {prop}, complete where fingers cover it"))
    return slots


class NeedsNames(Exception):
    """モデルが独自に分けたので、人が見てどれが何かを指定する必要がある。"""

    def __init__(self, folder: Path, slots: List[Slot]):
        self.folder, self.slots = folder, slots
        names = ", ".join(s.name for s in slots)
        super().__init__(
            f"Open {folder / 'contact.jpg'} and fill in {folder / 'names.json'}, then run the same command again.\n"
            f"Allowed names: {names} (or null to drop a layer). Layers with the same name are merged.")


def flatten(path, backdrop=(236, 236, 236)) -> Image.Image:
    image = load_rgba(path)
    base = Image.new("RGBA", image.size, (*backdrop, 255))
    base.alpha_composite(image)
    return base.convert("RGB")


def repeated(images: Sequence[Image.Image]) -> List[bool]:
    """直前と同じ絵なら True。モデルは同じ層を 2 枚返すことがある。"""
    small = [np.asarray(premultiply(im.resize((128, 128), Image.Resampling.BOX))).astype(np.float32) for im in images]
    drawn = lambda a: max(1.0, float((a[..., 3] > 8).sum()))
    return [i > 0 and float(np.abs(a - small[i - 1]).mean(axis=2).sum()) / drawn(a) < 4 for i, a in enumerate(small)]


def cut_square(image: Image.Image, cx: float, cy: float, side: float, out: int = 1536):
    side = max(8, int(round(side)))
    x, y = int(round(cx - side / 2)), int(round(cy - side / 2))
    edge = np.asarray(image)[:6].reshape(-1, 3)
    tile = Image.new("RGB", (side, side), tuple(int(v) for v in np.median(edge, axis=0)))
    tile.paste(image, (-x, -y))
    return tile.resize((out, out), Image.Resampling.LANCZOS), (x, y, side, side)


def solid_box(layer: Layer, low=1.0, high=99.0):
    """キャンバスピクセルの外接矩形。わずかなゴミは無視し、空なら None。"""
    ys, xs = np.nonzero(layer.alpha() > 128)
    if len(xs) < 40:
        return None
    x, y, w, h = layer.box
    kx, ky = w / layer.image.width, h / layer.image.height
    x0, x1 = np.percentile(xs, [low, high])
    y0, y1 = np.percentile(ys, [low, high])
    return x + x0 * kx, y + y0 * ky, x + (x1 + 1) * kx, y + (y1 + 1) * ky


class Splitter:
    def __init__(self, source, out, provider: Provider, log=print):
        self.source = flatten(source, provider.backdrop)
        self.solid = mend.figure_mask(load_rgba(source))
        self.out = Path(out)
        self.provider = provider
        self.log = log
        self.head_box = None
        self.report: dict = {"provider": provider.id, "canvas": list(self.source.size), "passes": {}}

    def run_pass(self, name: str, image: Image.Image, box, context_is_picture: bool,
                 slots: Optional[List[Slot]] = None) -> Dict[str, Layer]:
        slots = slots or PASSES[name]
        folder = self.out / "raw" / name / self._fingerprint(image, slots)
        raw = self._cached(folder)
        if raw is None:
            self.log(f"[{name}] calling {self.provider.id} ...")
            result = self.provider.split(image, slots)
            if not result:
                raise ProviderError(f"{self.provider.id} returned no layers for the {name} pass")
            folder.mkdir(parents=True, exist_ok=True)
            image.save(folder / "input.png")
            if self.provider.mixes_order:
                result = [result[i] for i in order.base_first(result, [matte.is_opaque(r.image) for r in result])]
            for i, item in enumerate(result):
                if i and matte.is_opaque(item.image):
                    if matte.ready():
                        self.log(f"[{name}] layer {i} has no transparency, removing its background")
                        item.image = matte.remove_background(item.image)
                    else:
                        self.log(f"[{name}] layer {i} has no transparency; configure EnjakuAI for background removal")
                item.image.save(folder / f"{i:02d}.png")
            # 最後にアトミックに書く。これがあればフォルダーは完成している。
            meta = [{"file": f"{i:02d}.png", "box": list(r.box), "label": r.name} for i, r in enumerate(result)]
            tmp = folder / "layers.tmp"
            tmp.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
            os.replace(tmp, folder / "layers.json")
            raw = self._cached(folder)
        else:
            self.log(f"[{name}] using cached layers")
        images, boxes, labels = raw
        if self.provider.drifts:
            images, moved = align_all(images, image, context_is_picture)
        else:
            moved = []
        names = self._names(folder, images, labels, slots)
        if self.provider.mixes_order and not (folder / "names.json").is_file():
            kept = [i for i, n in enumerate(names) if n]
            for i, n in zip(kept, order.identify([images[i] for i in kept], [names[i] for i in kept], image)):
                names[i] = n
        x, y, w, h = box
        grouped: Dict[str, List[Layer]] = {}
        for item, b, slot in zip(images, boxes, names):
            if slot:
                grouped.setdefault(slot, []).append(
                    Layer(item, (x + b[0] * w, y + b[1] * h, b[2] * w, b[3] * h)))
        self.report["passes"][name] = {"folder": str(folder.relative_to(self.out)), "box": [round(v, 1) for v in box],
                                       "alignment": moved, "layers": names}
        return {k: merge(v) for k, v in grouped.items()}

    def _fingerprint(self, image, slots) -> str:
        buf = io.BytesIO()
        image.save(buf, "PNG")
        settings = json.dumps([self.provider.settings(), [(s.name, s.describe) for s in slots]], sort_keys=True)
        return hashlib.sha256(settings.encode() + buf.getvalue()).hexdigest()[:20]

    @staticmethod
    def _cached(folder: Path):
        index = folder / "layers.json"
        if not index.is_file():
            return None
        meta = json.loads(index.read_text(encoding="utf-8"))
        return [load_rgba(folder / m["file"]) for m in meta], [m["box"] for m in meta], [m["label"] for m in meta]

    def _names(self, folder: Path, images, labels, slots) -> List[Optional[str]]:
        allowed = {s.name for s in slots}
        path = folder / "names.json"
        if path.is_file():
            given = json.loads(path.read_text(encoding="utf-8"))
            names = [given.get(str(i), "?") for i in range(len(images))]
            bad = [n for n in names if n is not None and n not in allowed]
            if not bad:
                return names
            contact_sheet([(f"{i} {l}", im) for i, (im, l) in enumerate(zip(images, labels))], folder / "contact.jpg")
            raise NeedsNames(folder, slots)
        if self.provider.follows_order and len(images) == len(slots):
            return [s.name for s in slots]
        if self.provider.follows_order and len(images) > len(slots):
            again = repeated(images)
            if len(images) - sum(again) == len(slots):
                left = iter(slots)
                return [None if twice else next(left).name for twice in again]
        contact_sheet([(f"{i} {l}", im) for i, (im, l) in enumerate(zip(images, labels))], folder / "contact.jpg")
        path.write_text(json.dumps({str(i): "?" for i in range(len(images))}, indent=1), encoding="utf-8")
        raise NeedsNames(folder, slots)

    def run(self, cloth: bool = False, poses: Sequence["ArmPose"] = ()) -> Dict[str, Layer]:
        """`poses`：元絵と腕だけが違う絵。待機ポーズを先頭にする。"""
        src, (w, h) = self.source, self.source.size
        figure = self.run_figure()
        head = self.head_box
        if head is None:
            raise ProviderError("The figure pass returned no head; look at its contact sheet")
        x0, y0, x1, y1 = head
        if y0 > h * 0.55 or x1 - x0 > w * 0.9:
            raise ProviderError(f"The head layer is in an unlikely place ({[round(v) for v in head]}); stopping before more calls")
        # 長い横髪は頭の矩形を下へ伸ばす。顔はその上のほうにある。
        tall = min(y1 - y0, 1.3 * (x1 - x0))
        side = 1.2 * max(x1 - x0, tall)
        crop, box = cut_square(src, (x0 + x1) / 2, y0 + tall / 2, side)
        face = self.run_pass("head", crop, box, context_is_picture=True)
        if "face" not in face:
            raise ProviderError("The head pass returned no bare face")

        ex0, ey0, ex1, ey1 = self.find_eyes(face)
        crop, box = cut_square(src, (ex0 + ex1) / 2, (ey0 + ey1) / 2, 1.35 * max(ex1 - ex0, ey1 - ey0))
        eyes = self.run_pass("eyes", crop, box, context_is_picture=True)

        parts = {k: v for k, v in figure.items() if k not in ("background", "head")}
        parts.update({k: v for k, v in face.items() if k != "context"})
        parts.update({k: v for k, v in eyes.items() if k != "context"})
        if "brows" in parts:
            parts["brows"] = self.match_colour(parts["brows"], [face[k] for k in ("hair_front", "hair_side") if k in face])
        if "hair_side" in parts:
            parts["hair_side"] = self.extend_locks(figure["head"], parts["hair_side"], face)
        # 互いに独立した呼び出しなので、並行して待てる。
        with ThreadPoolExecutor(4) as pool:
            arms = [(p.name, pool.submit(self.run_pose, p.name, p.image, p.raised, p.prop)) for p in poses]
            if cloth and "body" in figure:
                parts.pop("body")
                parts.update(pool.submit(self.run_cloth, figure["body"]).result())
            for name, job in arms:
                parts.update({f"{part}@{name}": layer for part, layer in job.result().items()})
        return parts

    def run_figure(self) -> Dict[str, Layer]:
        box = (0, 0, *self.source.size)
        if not self.provider.two_sets:
            figure = self.run_pass("figure", self.source, box, context_is_picture=False)
            self.head_box = solid_box(figure["head"]) if "head" in figure else None
            return figure
        # 別々にキャッシュされるので、片方が失敗しても払い直すのはその分だけ。
        with ThreadPoolExecutor(2) as pool:
            jobs = [pool.submit(self.run_pass, f"figure-{which}", self.source, box, False, slots)
                    for which, slots in two_sets(PASSES["figure"]).items()]
        figure = {k: v for job in jobs for k, v in job.result().items() if k != "rest"}
        # 補修の前に測る。補修の調整で切り抜きが動くと、次の呼び出しを払い直すことになる。
        self.head_box = solid_box(figure["head"]) if "head" in figure else None
        figure, self.report["mend"] = mend.mend(figure, self.source, self.solid)
        self.log("[mend] " + ", ".join(f"{k} {v}" for k, v in self.report["mend"].items()))
        return figure

    def run_cloth(self, body: Layer) -> Dict[str, Layer]:
        """スカート、脚、リボン。全身パスが返した、腕と頭のない体から分ける。"""
        w, h = self.source.size
        picture = Image.new("RGBA", body.image.size, (150, 160, 175, 255))
        picture.alpha_composite(body.image)
        cloth = self.run_pass("cloth", picture.convert("RGB"), (0, 0, w, h), context_is_picture=False)
        return {k: v for k, v in cloth.items() if k != "background"}

    def run_pose(self, name: str, image, raised: Optional[str], prop: Optional[str]) -> Dict[str, Layer]:
        """1 つのポーズの腕。元絵と腕だけが違う絵から分ける。"""
        w, h = self.source.size
        layers = self.run_pass(f"pose-{name}", flatten(image, self.provider.backdrop), (0, 0, w, h), False, pose_slots(raised, prop))
        return {k: v for k, v in layers.items() if k not in ("background", "figure")}

    def find_eyes(self, face: Dict[str, Layer]):
        """絵と素の顔の差のうち、既知の部品を除いたものが目。"""
        size = self.source.size
        bare = np.asarray(face["face"].on_canvas(size)).astype(np.int16)
        drawn = np.asarray(self.source).astype(np.int16)
        skin = cv2.erode((bare[..., 3] > 200).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
        changed = (np.abs(bare[..., :3] - drawn).max(axis=2) > 48) & skin
        for name in ("hair_front", "hair_side", "brows", "nose_mouth"):
            if name in face:
                a = np.asarray(face[name].on_canvas(size))[..., 3]
                changed &= cv2.dilate((a > 60).astype(np.uint8), np.ones((5, 5), np.uint8)) == 0
        x0, y0, x1, y1 = solid_box(face["face"], 0, 100)
        fw, fh = x1 - x0, y1 - y0
        changed[: int(y0 + fh * 0.25)] = False
        changed[int(y0 + fh * 0.8):] = False
        blob = cv2.morphologyEx(changed.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        ys, xs = np.nonzero(blob)
        if len(xs) > 60:
            bx0, bx1 = np.percentile(xs, [1, 99])
            by0, by1 = np.percentile(ys, [1, 99])
            if 0.35 * fw < bx1 - bx0 < 1.05 * fw:
                return bx0, by0, bx1, by1
        self.log("[eyes] could not measure the eyes, using typical proportions")
        return x0 + fw * 0.12, y0 + fh * 0.42, x1 - fw * 0.12, y0 + fh * 0.7

    def match_colour(self, layer: Layer, above: List[Layer]) -> Layer:
        """単色の小さなパーツを、何にも隠れていない所で読んだ絵の色に合わせる。"""
        size = self.source.size
        mine = np.asarray(layer.on_canvas(size)).astype(np.float32)
        seen = mine[..., 3] > 200
        for other in above:
            seen &= np.asarray(other.on_canvas(size))[..., 3] < 8
        if seen.sum() < 25:
            return layer
        shift = np.median(np.asarray(self.source).astype(np.float32)[seen] - mine[..., :3][seen], axis=0)
        if np.abs(shift).max() > 110:  # もはや同じ物ではないので、触らない
            return layer
        a = np.asarray(layer.image).astype(np.float32)
        a[..., :3] = np.clip(a[..., :3] + shift, 0, 255)
        return Layer(Image.fromarray(a.round().astype(np.uint8)), layer.box)

    def extend_locks(self, head: Layer, locks: Layer, face: Dict[str, Layer]) -> Layer:
        """頭の切り抜きより長い髪は、その下を全身パスの絵で続ける。"""
        bottom = locks.box[1] + locks.box[3]
        x, y, w, h = head.box
        start = int((bottom - 0.02 * locks.box[3] - y) * head.image.height / h)
        if start >= head.image.height:
            return locks
        rows = np.arange(head.image.height)[:, None].repeat(head.image.width, 1)
        rest = head.keep(rows >= max(0, start))
        return locks if rest.is_empty(minimum=150) else merge([rest, locks])
