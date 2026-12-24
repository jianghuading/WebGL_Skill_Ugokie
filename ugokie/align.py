"""モデルが拡大・移動して返したレイヤーを、本来の位置に戻す。"""
from __future__ import annotations

import cv2
import numpy as np
from PIL import Image

from .layers import premultiply, unpremultiply


def _gray(image: Image.Image) -> np.ndarray:
    return cv2.cvtColor(np.asarray(image.convert("RGB")), cv2.COLOR_RGB2GRAY)


class Aligner:
    def __init__(self, reference: Image.Image):
        self.size = reference.size
        self.sift = cv2.SIFT_create(nfeatures=5000)
        self.points, self.words = self.sift.detectAndCompute(_gray(reference), None)

    def transform(self, layer: Image.Image, whole: bool = False):
        """レイヤー → 基準画像の 2x3 行列（回転なしの拡大と移動）。確信が持てなければ None。"""
        a = np.asarray(layer)[..., 3]
        mask = None if whole else cv2.erode((a > 140).astype(np.uint8) * 255, np.ones((5, 5), np.uint8))
        points, words = self.sift.detectAndCompute(_gray(layer), mask)
        if words is None or self.words is None or len(points) < 12 or len(self.points) < 2:
            return None
        pairs = cv2.BFMatcher().knnMatch(words, self.words, k=2)
        good = [p[0] for p in pairs if len(p) == 2 and p[0].distance < 0.72 * p[1].distance]
        if len(good) < 12:
            return None
        src = np.float32([points[m.queryIdx].pt for m in good])
        dst = np.float32([self.points[m.trainIdx].pt for m in good])
        found, inliers = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=3)
        if found is None or int(inliers.sum()) < max(12, len(good) * 0.3):
            return None
        scale = float(np.hypot(found[0, 0], found[1, 0]))
        turn = abs(np.degrees(np.arctan2(found[1, 0], found[0, 0])))
        if not 0.3 < scale < 3.3 or turn > 2:
            return None  # これらのモデルは拡大や移動はするが回転はしないので、これは誤った一致
        # インライアだけを使い、回転なしで当てはめ直す。
        ok = inliers.ravel().astype(bool)
        s, d = src[ok], dst[ok]
        sc, dc = s - s.mean(0), d - d.mean(0)
        k = float((sc * dc).sum() / max(1e-6, (sc * sc).sum()))
        shift = d.mean(0) - k * s.mean(0)
        return np.float64([[k, 0, shift[0]], [0, k, shift[1]]])


def is_still(m, tolerance: float = 1.5) -> bool:
    return abs(m[0, 0] - 1) < 0.004 and abs(m[0, 2]) < tolerance and abs(m[1, 2]) < tolerance


def warp(layer: Image.Image, m) -> Image.Image:
    data = np.asarray(premultiply(layer))
    moved = cv2.warpAffine(data, m, layer.size, flags=cv2.INTER_AREA if m[0, 0] < 0.7 else cv2.INTER_CUBIC,
                           borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    return unpremultiply(Image.fromarray(moved))


def align_all(layers, reference: Image.Image, context_is_picture: bool):
    """RGBA レイヤーを `reference` に位置合わせする。(layers, report) を返す。

    レイヤー 0 自体が絵のとき（切り抜きパス）は、特徴が少なすぎて単独では合わせられない
    小さなレイヤーに、その変換を代わりに使う。"""
    if not layers:
        return layers, []
    size = layers[0].size
    aligner = Aligner(reference.convert("RGB").resize(size, Image.Resampling.LANCZOS))
    shared = aligner.transform(layers[0], whole=True) if context_is_picture else None
    out, report = [], []
    for i, layer in enumerate(layers):
        if layer.size != size:
            layer = layer.resize(size, Image.Resampling.LANCZOS)
        m = (shared if context_is_picture else None) if i == 0 else aligner.transform(layer)
        how = "matched"
        if m is None and shared is not None:
            m, how = shared, "from layer 0"
        if m is None:
            out.append(layer)
            report.append({"layer": i, "result": "unverified"})
        elif is_still(m):
            out.append(layer)
            report.append({"layer": i, "result": "in place"})
        else:
            out.append(warp(layer, m))
            report.append({"layer": i, "result": "moved", "how": how, "scale": round(float(m[0, 0]), 4),
                           "shift": [round(float(m[0, 2]), 1), round(float(m[1, 2]), 1)]})
    return out, report
