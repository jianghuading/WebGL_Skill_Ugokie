"""手足のピクセルから関節を見つける。

どの手足も曲がった管とみなし、縁から最も遠い所を通る中心線を根元から先端まで引く。
その線を 3 本の線分（上腕・前腕・手、または、もも・すね・足）で近似した折れ目が関節になる。"""
from __future__ import annotations

import heapq
from typing import Optional

import cv2
import numpy as np

from .layers import Layer

#: 計測に使う画像の長辺。関節の位置には十分で、中心線の探索が速い。
WORK = 480
#: 3 つの骨の長さの割合の目安。まっすぐな手足では折れ目が見えないので、これで決まる。
SHARES = {"arm": (0.38, 0.36, 0.26), "leg": (0.42, 0.37, 0.21)}


def unit(v):
    v = np.asarray(v, float)
    return v / max(1e-6, float(np.hypot(*v)))


def spread(mask: np.ndarray, start) -> np.ndarray:
    """マスクの中だけを通った、`start` からの距離。届かない所は -1。"""
    far = np.full(mask.shape, -1, np.int32)
    front = np.zeros(mask.shape, np.uint8)
    front[start[1], start[0]] = 1
    far[front > 0] = 0
    kernels = [cv2.getStructuringElement(k, (3, 3)) for k in (cv2.MORPH_RECT, cv2.MORPH_CROSS)]
    for step in range(1, mask.shape[0] * mask.shape[1]):
        front = cv2.dilate(front, kernels[step % 2]) & mask  # 四角と十字を交互に使うと、ほぼ円く広がる
        new = (front > 0) & (far < 0)
        if not new.any():
            break
        far[new] = step
    return far


class Shape:
    """1 枚のレイヤーの形。座標はすべてキャンバスのピクセルで受け渡しする。"""

    def __init__(self, layer: Layer, size, solid: bool = True):
        self.k = min(1.0, WORK / max(size))
        a = np.asarray(layer.on_canvas(size))[..., 3]
        small = cv2.resize(a, None, fx=self.k, fy=self.k, interpolation=cv2.INTER_AREA)
        self.mask = (small > 110).astype(np.uint8)
        if solid:
            self.mask = self._whole(self.mask)
        self.depth = cv2.distanceTransform(cv2.copyMakeBorder(self.mask, 1, 1, 1, 1, cv2.BORDER_CONSTANT), cv2.DIST_L2, 5)[1:-1, 1:-1]
        ys, xs = np.nonzero(self.mask)
        #: 中のピクセルの位置（キャンバス座標）。
        self.points = (np.stack([xs, ys], 1) + 0.5) / self.k

    @staticmethod
    def _whole(mask):
        """離れた切れ端を捨て、手前の物で分断された手足はつなぐ。"""
        for reach in (0, 5, 9, 17, 33, 65):
            closed = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (reach, reach))) if reach else mask
            count, zone, stats, _ = cv2.connectedComponentsWithStats(closed)
            if count < 2:
                return mask
            area = stats[:, cv2.CC_STAT_AREA].copy()
            area[0] = 0
            if (area > 0.06 * area.sum()).sum() == 1:
                break
        out = (zone == int(area.argmax())).astype(np.uint8)
        # 指の間などの小さな穴は、中心線を乱すのでふさぐ。
        edges, _ = cv2.findContours(out, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        full = cv2.drawContours(np.zeros_like(out), edges, -1, 1, -1)
        return full if full.sum() < 1.08 * out.sum() else out

    def pixel(self, at):
        """キャンバス上の点に最も近い、中のピクセル。"""
        i = int(((self.points - at) ** 2).sum(1).argmin())
        return tuple(int(v) for v in self.points[i] * self.k)

    def canvas(self, pixel):
        return (np.asarray(pixel, float) + 0.5) / self.k

    def radius(self, at) -> float:
        x, y = self.pixel(at)
        return float(self.depth[y, x]) / self.k

    def has(self, at) -> bool:
        x, y = (int(v * self.k) for v in at)
        return 0 <= y < self.mask.shape[0] and 0 <= x < self.mask.shape[1] and self.mask[y, x] > 0

    def ends(self):
        """形の中を通って最も遠い 2 点。"""
        a = self.pixel(self.points.mean(0))
        for _ in range(3):
            far = spread(self.mask, a)
            b = tuple(int(v) for v in np.unravel_index(far.argmax(), far.shape)[::-1])
            a, b = b, a
        return self.canvas(a), self.canvas(b)

    def point(self, root) -> np.ndarray:
        """`root` から遠い側にある、最もとがった先。弓なりの尾では、最も遠い点は背の側に来てしまう。"""
        far = spread(self.mask, self.pixel(root))
        size = 2 * int(np.percentile(self.depth[self.mask > 0], 95)) + 1
        crowd = cv2.blur(self.mask.astype(np.float32), (size, size), borderType=cv2.BORDER_CONSTANT)
        score = np.where(far > 0.75 * far.max(), far / far.max() - crowd, -9)
        return self.canvas(np.unravel_index(score.argmax(), score.shape)[::-1])

    def path(self, start, stop) -> np.ndarray:
        """縁からなるべく離れて `start` から `stop` へ行く中心線。"""
        a, b = self.pixel(start), self.pixel(stop)
        wide = max(1.0, float(np.percentile(self.depth[self.mask > 0], 95)))
        price = (0.02 + (wide / np.maximum(self.depth, 0.5)) ** 2).tolist()
        inside = self.mask.tolist()
        h, w = self.mask.shape
        best, back, heap = {a: 0.0}, {}, [(0.0, a)]
        steps = [(dx, dy, float(np.hypot(dx, dy))) for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy]
        while heap:
            cost, at = heapq.heappop(heap)
            if at == b:
                break
            if cost > best[at]:
                continue
            for dx, dy, size in steps:
                x, y = at[0] + dx, at[1] + dy
                if 0 <= x < w and 0 <= y < h and inside[y][x]:
                    total = cost + price[y][x] * size
                    if total < best.get((x, y), 1e18):
                        best[(x, y)], back[(x, y)] = total, at
                        heapq.heappush(heap, (total, (x, y)))
        line = [b]
        while line[-1] in back:
            line.append(back[line[-1]])
        return self.canvas(np.array(line[::-1]))

    def inset(self, line: np.ndarray) -> int:
        """中心線の端のうち、丸い先端の円の中心まで入った所。関節はここにある。"""
        depth = np.array([self.radius(p) for p in line[: max(3, int(len(line) * 0.45))]])
        depth = np.convolve(np.pad(depth, 2, mode="edge"), np.ones(5) / 5, "valid")
        along = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))][: len(depth)]
        for i in range(len(depth)):
            j = int(np.searchsorted(along, along[i] + max(4 / self.k, depth[i] * 0.4)))
            if j >= len(depth):
                break
            if depth[j] - depth[i] < 0.25 * (along[j] - along[i]):
                return i
        return int(depth.argmax())


def resample(line: np.ndarray, n: int) -> np.ndarray:
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
    at = np.linspace(0, along[-1], n)
    return np.stack([np.interp(at, along, line[:, i]) for i in (0, 1)], 1)


def crossing(a: np.ndarray, b: np.ndarray, near, reach: float):
    """2 つの骨の中ほどに引いた直線の交点。中心線は曲がり角の内側を通るので、関節はその外にある。"""
    lines = []
    for p in (a, b):
        p = p[int(len(p) * 0.15): max(int(len(p) * 0.15) + 3, int(len(p) * 0.85))]
        if len(p) < 3:
            return near
        lines.append((p.mean(0), np.linalg.svd(p - p.mean(0))[2][0]))
    (p, u), (q, v) = lines
    cross = u[0] * v[1] - u[1] * v[0]
    if abs(cross) < np.sin(np.radians(22)):
        return near  # ほぼまっすぐなら、交点の位置は当てにならない
    at = p + u * ((q - p)[0] * v[1] - (q - p)[1] * v[0]) / cross
    away = at - near
    size = float(np.hypot(*away))
    return near + away * min(1.0, reach / max(size, 1e-6))


def limb(shape: Shape, root, tip, kind: str, cover: Optional[np.ndarray] = None):
    """[付け根, ひじ／ひざ, 手首／足首, 指先／つま先]。`cover` は手前の服の範囲（Shape と同じ縮尺のマスク）。"""
    line = shape.path(root, tip)
    line = line[shape.inset(line):]
    n = 72
    p = resample(line, n)
    wide = np.array([shape.radius(v) for v in p])
    size = max(1e-6, float(np.hypot(*np.diff(p, axis=0).T).sum()))
    typical = float(np.median(wide[: n // 2]))

    # chord[i, j]：i から j までを 1 本の線分とみなしたときの、中心線のずれの 2 乗の合計。
    chord = np.full((n, n), 1e9)
    for i in range(n - 2):
        for j in range(i + 2, n):
            u = unit(p[j] - p[i])
            d = p[i: j + 1] - p[i]
            chord[i, j] = ((d[:, 0] * u[1] - d[:, 1] * u[0]) ** 2).sum()
    want = SHARES[kind]
    best, found = 1e18, (n // 3, 2 * n // 3)
    for i in range(int(n * 0.2), int(n * 0.68)):
        for j in range(i + int(n * 0.12), int(n * 0.93)):
            share = (i / (n - 1), (j - i) / (n - 1), (n - 1 - j) / (n - 1))
            cost = (chord[0, i] + chord[i, j] + 0.6 * chord[j, n - 1]) / n / typical ** 2
            cost += sum(((s - w) / 0.1) ** 2 for s, w in zip(share, want)) * 0.012
            if kind == "arm":
                cost += 0.1 * wide[j] / typical  # 手首は前腕と手のひらの間のくびれ
            if cost < best:
                best, found = cost, (i, j)
    i, j = found
    middle = crossing(p[: i + 1], p[i: j + 1], p[i], wide[i] * 0.9)
    last = p[j] if kind == "arm" else crossing(p[i: j + 1], p[j:], p[j], wide[j] * 0.9)

    # 指は広がり、かかとは後ろへ出る。先端は線の終点ではなく、手首・足首から先の全体から決める。
    far = spread(shape.mask, shape.pixel(p[0]))
    x, y = shape.pixel(p[j])
    ys, xs = np.nonzero(far > far[y, x])
    rest = shape.canvas(np.stack([xs, ys], 1))
    away = np.hypot(*(rest - last).T)
    near = away < 1.35 * size * (n - 1 - j) / (n - 1)  # 深く曲げた腕では、触れ合った上腕まで先端側に入る
    rest, away = rest[near], away[near]
    if len(rest) < 4:
        end = p[-1]
    elif kind == "arm":
        u = unit(rest.mean(0) - last)
        end = last + u * np.percentile((rest - last) @ u, 98.5)
    else:
        toe = rest[away.argmax()]
        end = rest[(away > away.max() * 0.95) & (np.hypot(*(rest - toe).T) < typical * 0.6)].mean(0)
    start = p[0]
    if cover is not None:
        start = under(start, middle, last, kind, cover, shape.k)
    return [np.asarray(v, float) for v in (start, middle, last, end)]


def under(start, middle, last, kind, cover, k):
    """付け根が服に隠れて描かれていないと、上の骨だけ短い。同じ向きのまま、服の下へ延ばす。"""
    have, lower = float(np.hypot(*(start - middle))), float(np.hypot(*(last - middle)))
    if have > 0.75 * lower:
        return start
    u = unit(start - middle)
    ray = [middle + u * d for d in np.arange(have, 0.92 * lower, 1 / k)]
    inside = [p for p in ray if 0 <= p[1] * k < cover.shape[0] and 0 <= p[0] * k < cover.shape[1] and cover[int(p[1] * k), int(p[0] * k)]]
    return inside[-1] if inside else start


def blade(shape: Shape, hand=None):
    """武器の [握り, 切っ先]。`hand` は握っている手の中心。"""
    mean = shape.points.mean(0)
    u = np.linalg.svd(shape.points - mean, full_matrices=False)[2][0]
    along = (shape.points - mean) @ u
    lo, hi = along.min(), along.max()
    if hand is None:
        # 手が分からなければ、最も太い所（鍔や刃の付け根）に近いほうの端を柄とみなす。
        across = np.abs((shape.points - mean) @ np.array([-u[1], u[0]]))
        bins = np.clip(((along - lo) / (hi - lo) * 24).astype(int), 0, 23)
        widest = (int(np.argmax([across[bins == b].max(initial=0) for b in range(24)])) + 0.5) / 24
        grip = lo + (hi - lo) * (widest * 0.5 if widest < 0.5 else 1 - (1 - widest) * 0.5)
    else:
        grip = float(np.clip((np.asarray(hand) - mean) @ u, lo, hi))
    end = hi if hi - grip > grip - lo else lo
    side = np.abs(along - end) < (hi - lo) * 0.01
    return mean + u * grip, shape.points[side].mean(0)


def cloth_axis(shape: Shape, pivot, hang: float = 0.0):
    """布や髪の、支点から縁までの向き。ここを軸にして揺れる。`hang` は真下へ寄せる強さ。"""
    pivot = np.asarray(pivot, float)
    u = unit(unit(shape.points.mean(0) - pivot) + np.array([0.0, hang]))
    return pivot + u * np.percentile((shape.points - pivot) @ u, 98)
