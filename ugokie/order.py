"""順番を守らずに返ってきたレイヤーが、それぞれ何なのかを絵から見分ける。"""
from __future__ import annotations

from itertools import permutations
from typing import List, Sequence

import numpy as np
from PIL import Image

from .layers import premultiply

#: (a, b)：a は b より上にある。
ABOVE = [("lash_upper", "eye_white"), ("lash_upper", "iris"), ("eye_white", "lash_lower"), ("iris", "lash_lower"),
         ("highlight", "lash_lower"), ("lash_upper", "lash_lower"), ("brows", "nose_mouth"), ("hair_front", "hair_side"),
         ("hair_front", "nose_mouth"), ("headwear", "head"), ("head", "arms"), ("head", "body"), ("body", "legs"), ("body", "skirt_back")]
#: a は b より明るい。
BRIGHTER = [("highlight", "lash_lower"), ("highlight", "lash_upper"), ("highlight", "iris"), ("eye_white", "iris"),
            ("eye_white", "lash_upper"), ("eye_white", "lash_lower")]
#: a は b より広い。
LARGER = [("eye_white", "highlight"), ("iris", "highlight"), ("face", "nose_mouth"), ("face", "brows"),
          ("hair_front", "brows"), ("hair_front", "nose_mouth"), ("hair_side", "brows"), ("hair_side", "nose_mouth"),
          ("head", "headwear"), ("arms", "headwear"), ("body", "arms"), ("sleeves", "hands")]
#: 空でもよいもの。ほかの名前に空のレイヤーが当たるのはおかしい。
OPTIONAL = {"headwear", "prop", "ribbons", "highlight"}
#: 関係が 1 つ崩れるごとの罰。重ねた絵の色の差（0〜255）と同じ物差し。
PENALTY = 6
SIDE = 160


def base_first(images: Sequence, opaque: Sequence[bool]) -> List[int]:
    """枠いっぱいの絵（背景や下地）を先頭にした並び。ほかの順番は変えない。"""
    first = next((i for i, full in enumerate(opaque) if full), 0)
    return [first] + [i for i in range(len(images)) if i != first]


def identify(images: Sequence[Image.Image], names: Sequence[str], picture: Image.Image) -> List[str]:
    """位置合わせ済みのレイヤーの名前。先頭は下地で確定。元絵に最も近く重なる並びを選ぶ。"""
    count = len(names)
    if count < 3 or len(images) != count:
        return list(names)
    box = _region(images[1:])
    small = [np.asarray(premultiply(im).resize((SIDE, SIDE), Image.Resampling.BOX, box=box)).astype(np.float32) for im in images]
    frame = tuple(v * k for v, k in zip(box, (picture.width / images[0].width, picture.height / images[0].height) * 2))
    want = np.asarray(picture.convert("RGB").resize((SIDE, SIDE), Image.Resampling.BOX, box=frame)).astype(np.float32)
    facts = [_facts(a) for a in small]
    best, best_cost = None, np.inf
    for order in permutations(range(1, count)):
        which = dict(zip(names, (0, *order)))
        out = small[0][..., :3]
        for i in order:
            out = out * (1 - small[i][..., 3:] / 255) + small[i][..., :3]
        cost = float(np.abs(out - want).mean())
        for relations, value, sign in ((ABOVE, 0, -1), (BRIGHTER, 1, 1), (LARGER, 2, 1)):
            for a, b in relations:
                if a in which and b in which and facts[which[a]] and facts[which[b]]:
                    cost += PENALTY * (sign * (facts[which[a]][value] - facts[which[b]][value]) < 0)
        cost += PENALTY * sum(facts[i] is None and name not in OPTIONAL for name, i in which.items())
        # 差がなければ、返ってきた順番を信じる。
        cost += 0.02 * sum(i != j for i, j in zip(order, range(1, count)))
        if cost < best_cost:
            best, best_cost = order, cost
    out = [names[0]] * count
    for name, i in zip(names[1:], best):
        out[i] = name
    return out


def _region(images):
    """どれかのレイヤーに中身がある範囲。小さな目鼻がつぶれないように切り取る。"""
    w, h = images[0].size
    seen = np.max([np.asarray(im.getchannel("A").resize((256, 256), Image.Resampling.BOX)) for im in images], axis=0) > 20
    ys, xs = np.nonzero(seen)
    if not len(xs):
        return (0, 0, w, h)
    return (xs.min() * w / 256, ys.min() * h / 256, (xs.max() + 1) * w / 256, (ys.max() + 1) * h / 256)


def _facts(a: np.ndarray):
    """(重心の高さ, 明るさ, 面積)。空なら None。"""
    weight = a[..., 3] / 255
    total = float(weight.sum())
    if total < 4:
        return None
    rows = np.arange(a.shape[0], dtype=np.float32)[:, None]
    return float((weight * rows).sum() / total), float(a[..., :3].mean(axis=2).sum() / total), total
