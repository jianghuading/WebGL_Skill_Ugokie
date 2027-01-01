"""テスト用の図形だけの格闘キャラクター 2 体。関節の正解を知っているので、推定の誤差を測れる。

beast は四つんばい、upright は武器を構えた立ち姿で、どちらも左向き。実行時に描く。
beast は腰に差した短剣も持つ。抜いた腕と刃（末尾 _D）は、別の絵から来たようにキャンバスの別の所に描く。"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

#: 下の座標は元絵を見ながら測った目盛り。これを掛けるとキャンバスのピクセルになる。
SCALE = 0.5
INK = (38, 32, 44)
FUR, HAIR, HAIR_BACK, SKIN = (132, 130, 150), (150, 148, 170), (104, 100, 128), (244, 208, 184)
SHIRT_N, SHIRT_F, VEST, BELT = (236, 226, 204), (188, 180, 168), (150, 84, 48), (84, 50, 34)
TROUSER_N, TROUSER_F, BOOT_N, BOOT_F = (98, 78, 62), (68, 56, 50), (158, 100, 58), (112, 72, 46)
CAPE, SKIRT, STEEL, GOLD = (122, 106, 84), (190, 178, 152), (200, 208, 220), (236, 178, 40)

#: 手先は指の扇の真ん中、つま先は靴の先。頭の中心と半径は head。
BEAST = {
    "size": (2212, 1660), "style": "beast", "ground": 1500,
    "neck": (770, 705), "waist": (1190, 745), "hips": (1350, 800), "crown": (600, 290),
    "shoulder_N": (965, 760), "elbow_N": (950, 1050), "wrist_N": (835, 1310), "fingers_N": (752, 1520),
    "shoulder_F": (700, 800), "elbow_F": (625, 1050), "wrist_F": (450, 1300), "fingers_F": (340, 1470),
    "hip_N": (1395, 805), "knee_N": (1420, 1185), "ankle_N": (1815, 1290), "toe_N": (1740, 1490), "heel_N": (1868, 1330),
    "hip_F": (1305, 795), "knee_F": (870, 1040), "ankle_F": (1175, 1285), "toe_F": (1005, 1440), "heel_F": (1212, 1345),
    "tail_root": (1440, 650), "tail_tip": (1950, 480), "pommel": (1200, 628), "guard": (1312, 670), "sheath": (1550, 738),
    "shoulder_D": (1500, 420), "elbow_D": (1610, 690), "wrist_D": (1500, 930), "fingers_D": (1450, 1060),
    "grip_D": (1474, 1000), "point_D": (1110, 1130),
}
UPRIGHT = {
    "size": (1932, 1932), "style": "upright", "ground": 1862,
    "neck": (925, 530), "waist": (955, 880), "hips": (970, 1010), "crown": (915, 185),
    "shoulder_N": (1115, 640), "elbow_N": (1195, 850), "wrist_N": (1150, 975), "fingers_N": (1108, 1090),
    "shoulder_F": (830, 645), "elbow_F": (775, 835), "wrist_F": (625, 920), "fingers_F": (485, 990),
    "hip_N": (1060, 1010), "knee_N": (1195, 1400), "ankle_N": (1305, 1725), "toe_N": (1312, 1845), "heel_N": (1330, 1790),
    "hip_F": (880, 1010), "knee_F": (738, 1395), "ankle_F": (700, 1690), "toe_F": (505, 1800), "heel_F": (712, 1765),
    "grip_N": (1130, 1045), "point_N": (770, 1205), "grip_F": (545, 960), "point_F": (420, 760),
    "tail_root": (1140, 990), "tail_tip": (1540, 985),
}
LAYERS = ["tail", "hair_back", "arm_F", "weapon_F", "leg_F", "leg_N", "skirt", "torso", "weapon_sheathed", "weapon_N",
          "arm_N", "arm_N@draw", "cape", "head", "eyes_shut", "mouth_open"]
#: 抜刀に使う 3 枚。これを除くと、爪だけで戦う姿になる。
DRAW = ("weapon_sheathed", "arm_N@draw", "weapon_N")


class Pen:
    """倍の大きさで描いて縮め、縁をなめらかにする。"""

    def __init__(self, size):
        self.size, self.k = tuple(round(v * SCALE) for v in size), SCALE * 2
        self.image = Image.new("RGBA", tuple(v * 2 for v in self.size), (0, 0, 0, 0))
        self.draw = ImageDraw.Draw(self.image)

    def tube(self, points, fill, ink=5):
        """(x, y, 半径) を結ぶ管。先に太い線画色、次に中の色を塗る。"""
        dots = []
        for (x0, y0, r0), (x1, y1, r1) in zip(points, points[1:]):
            n = max(2, int(np.hypot(x1 - x0, y1 - y0) / 3))
            dots += [(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r0 + (r1 - r0) * t) for t in np.linspace(0, 1, n)]
        for grow, colour in ((ink, INK), (0, fill)):
            for x, y, r in dots:
                self.draw.ellipse([(v + s * (r + grow)) * self.k for s in (-1, 1) for v in (x, y)], fill=colour)

    def shape(self, points, fill, ink=5):
        flat = [(x * self.k, y * self.k) for x, y in points]
        self.draw.polygon(flat, fill=fill)
        self.draw.line(flat + flat[:2], fill=INK, width=max(1, round(ink * self.k)), joint="curve")

    def line(self, points, fill, width):
        self.draw.line([(x * self.k, y * self.k) for x, y in points], fill=fill, width=max(1, round(width * self.k)), joint="curve")

    def done(self):
        return self.image.resize(self.size, Image.Resampling.BOX)


def curve(points, n=40):
    """点を通るなめらかな曲線（Catmull-Rom）。"""
    p = [np.array(v, float) for v in (points[0], *points, points[-1])]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out + [tuple(p[-1])]


def zigzag(points, depth):
    """毛皮のぎざぎざの縁。"""
    out = []
    for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1]):
        n = max(1, int(np.hypot(x1 - x0, y1 - y0) / 46))
        for i in range(n):
            a, b = i / n, (i + 0.5) / n
            nx, ny = y1 - y0, x0 - x1
            size = np.hypot(nx, ny)
            out += [(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a),
                    (x0 + (x1 - x0) * b + nx / size * depth, y0 + (y1 - y0) * b + ny / size * depth)]
    return out


def arm(pen, f, side, thick):
    (sx, sy), (ex, ey), (wx, wy), (tx, ty) = (f[f"{k}_{side}"] for k in ("shoulder", "elbow", "wrist", "fingers"))
    cuff = (ex + (wx - ex) * 0.22, ey + (wy - ey) * 0.22)
    d = np.array([tx - wx, ty - wy], float)
    across = np.array([-d[1], d[0]])
    palm = np.array([wx, wy]) + d * 0.42
    if f"grip_{side}" in f:  # 柄を握ったこぶし
        pen.tube([(wx, wy, thick * 0.42), (*palm, thick * 0.6), (wx + d[0] * 0.72, wy + d[1] * 0.72, thick * 0.52)], SKIN)
    else:
        for u, far in ((-0.5, 0.86), (-0.17, 1), (0.17, 1), (0.5, 0.8)):
            tip = np.array([wx, wy]) + d * far + across * u * 0.9
            pen.tube([(*(palm + across * u * 0.42), thick * 0.24), (*tip, thick * 0.1)], SKIN)
        pen.tube([(wx, wy, thick * 0.4), (*palm, thick * 0.62)], SKIN)
    pen.tube([(*cuff, thick * 0.66), (wx, wy, thick * 0.44)], SKIN)
    pen.tube([(sx, sy, thick * 1.12), (ex, ey, thick), (*cuff, thick * 1.02)], SHIRT_F if side == "F" else SHIRT_N)


def leg(pen, f, side, thick):
    (hx, hy), (kx, ky), (ax, ay), (tx, ty) = (f[f"{k}_{side}"] for k in ("hip", "knee", "ankle", "toe"))
    boot, trouser = (BOOT_N, TROUSER_N) if side == "N" else (BOOT_F, TROUSER_F)
    top = (kx + (ax - kx) * 0.42, ky + (ay - ky) * 0.42)
    size = np.hypot(tx - ax, ty - ay)
    toe = (tx - (tx - ax) / size * thick * 0.36, ty - (ty - ay) / size * thick * 0.36, thick * 0.36)
    heel = f[f"heel_{side}"]
    pen.tube([(*top, thick * 0.66), (ax, ay, thick * 0.58), (*heel, thick * 0.4), toe, (ax, ay, thick * 0.5)], boot)
    pen.line([heel, (tx, ty)], INK, 5)
    pen.tube([(hx, hy, thick * 1.2), (kx, ky, thick * 0.92), (*top, thick * 0.72)], trouser)
    pen.tube([(*top, thick * 0.8), (top[0] + (ax - top[0]) * 0.18, top[1] + (ay - top[1]) * 0.18, thick * 0.76)], boot)


def weapon(pen, f, side, width):
    grip, point = np.array(f[f"grip_{side}"], float), np.array(f[f"point_{side}"], float)
    d = point - grip
    n = np.array([-d[1], d[0]]) / np.hypot(*d) * width
    pen.tube([(*(grip - d * 0.22), width * 0.55), (*(grip + d * 0.14), width * 0.55)], BELT)
    guard = grip + d * 0.17
    pen.shape([guard + n * 0.8, grip + d * 0.8 + n * 0.8, point, guard - n * 0.8], STEEL)
    pen.tube([(*(guard + n * 1.5), 9), (*(guard - n * 1.5), 9)], STEEL)


def face(pen, name, at, r):
    """`at` は頭の中心。左を向くので、目鼻は中心より左にある。"""
    x, y = at
    p = lambda u, v: (x + u * r, y + v * r)
    if name == "head":
        for tip, a, b in ((( -1.0, -1.12), (-0.86, -0.36), (-0.34, -0.8)), ((0.5, -1.42), (0.02, -0.84), (0.66, -0.42))):
            pen.shape([p(*a), p(*tip), p(*b)], FUR)
        pen.line(curve([p(-0.3, -0.9), p(-0.42, -1.2), p(-0.12, -1.3)], 12), HAIR, r * 0.07)
        pen.tube([(*p(0, 0), r), (*p(0.06, 0.2), r * 0.9)], HAIR)
        pen.shape([p(-0.86, -0.1), p(0.36, -0.2), p(0.42, 0.42), p(-0.24, 0.98), p(-0.74, 0.5)], SKIN)
        pen.shape([p(-1, -0.1), p(-0.6, -0.6), p(0.4, -0.7), p(0.5, 0), p(0.2, -0.16), p(-0.1, 0.1), p(-0.3, -0.16), p(-0.62, 0.08)], HAIR)
        for u, w in ((-0.6, 0.11), (0.02, 0.15)):
            pen.shape([p(u - w, 0.18), p(u + w, 0.1), p(u + w, 0.36), p(u - w, 0.38)], "white", 4)
            pen.tube([(*p(u - w * 0.2, 0.22), r * 0.08), (*p(u - w * 0.2, 0.28), r * 0.08)], GOLD, 3)
        pen.line([p(-0.42, 0.72), p(-0.18, 0.7)], INK, r * 0.03)
    elif name == "eyes_shut":
        for u, w in ((-0.6, 0.15), (0.02, 0.19)):
            pen.shape([p(u - w, 0.06), p(u + w, 0.02), p(u + w, 0.44), p(u - w, 0.44)], SKIN, 0.1)
            pen.line(curve([p(u - w * 0.8, 0.26), p(u, 0.36), p(u + w * 0.8, 0.24)], 8), INK, r * 0.05)
    else:
        pen.tube([(*p(-0.4, 0.72), r * 0.09), (*p(-0.2, 0.71), r * 0.1)], (120, 36, 44), 4)
        pen.line([p(-0.42, 0.66), p(-0.2, 0.65)], "white", r * 0.04)


def draw(f, name):
    """1 枚のレイヤー。そのキャラクターが持たないものは None。"""
    beast, pen = f["style"] == "beast", Pen(f["size"])
    head = (610, 495) if beast else (905, 345)
    if name in ("head", "eyes_shut", "mouth_open"):
        face(pen, name, head, 205 if beast else 160)
    elif name == "tail":
        middle = [(1600, 730), (1800, 800), (1930, 680)] if beast else [(1240, 1090), (1390, 1160), (1510, 1100)]
        line = curve([f["tail_root"], *middle, f["tail_tip"]])
        radius = (105 if beast else 80) * np.interp(np.linspace(0, 1, len(line)), (0, 0.45, 0.75, 1), (0.42, 1, 0.8, 0.05))
        pen.tube([(x, y, r) for (x, y), r in zip(line, radius)], FUR)
    elif name == "hair_back":
        x, y = head
        r = 205 if beast else 160
        pen.shape(zigzag([(x - r * 0.2, y - r * 0.8), (x + r * 0.7, y - r * 0.7), (x + r * 1.3, y + r * 0.2), (x + r * 1.1, y + r * 0.95),
                          (x + r * 0.2, y + r * 1.25)], r * 0.1), HAIR_BACK)
    elif name in DRAW and "grip_D" in f:
        if name == "arm_N@draw":
            arm(pen, f, "D", 76)
        elif name == "weapon_N":
            weapon(pen, f, "D", 24)
        else:
            pen.tube([(*f["pommel"], 19), (*f["guard"], 17)], BELT)
            pen.tube([(1326, 628, 9), (1296, 708, 9)], STEEL)
    elif "@" in name:
        return None
    elif name.startswith("arm"):
        arm(pen, f, name[-1], (76 if beast else 62) * (1 if name[-1] == "N" else 0.92))
    elif name.startswith("leg"):
        leg(pen, f, name[-1], (100 if beast else 82) * (1 if name[-1] == "N" else 0.9))
    elif name.startswith("weapon"):
        if f"grip_{name[-1]}" not in f:
            return None
        weapon(pen, f, name[-1], 24 if name[-1] == "N" else 16)
    elif name == "torso":
        (nx, ny), (wx, wy), (hx, hy) = f["neck"], f["waist"], f["hips"]
        if beast:
            pen.tube([(nx - 60, ny - 60, 48), (nx, ny, 58)], SKIN)
            pen.tube([(860, 730, 122), (960, 745, 146), (wx, wy, 124), (hx, hy, 132)], VEST)
            pen.shape([(1235, 610), (1300, 620), (1290, 900), (1225, 880)], BELT)
            (gx, gy), (tx, ty) = f["guard"], f["sheath"]
            pen.shape([(gx + 14, gy - 34), (tx - 40, ty - 36), (tx, ty), (tx - 60, ty + 26), (gx - 8, gy + 34)], VEST)  # 空の鞘は胴に残る
        else:
            pen.tube([(nx - 6, ny - 70, 46), (nx, ny, 54)], SKIN)
            pen.tube([(900, 640, 96), (1000, 640, 100)], VEST)
            pen.tube([(950, 650, 134), (wx, wy, 108), (hx, hy - 30, 130)], VEST)
            pen.shape([(838, 860), (1072, 846), (1080, 900), (842, 916)], BELT)
    elif name == "skirt":
        if beast:
            pen.shape([(1290, 600), (1400, 610), (1500, 720), (1600, 960), (1555, 1030), (1470, 900), (1440, 1045), (1240, 1085),
                       (1060, 1010), (1090, 860), (1240, 830)], SKIRT)
        else:
            pen.shape([(830, 930), (1100, 920), (1210, 1100), (1280, 1300), (1235, 1345), (1180, 1240), (1160, 1370), (920, 1385), (650, 1300),
                       (760, 1060)], SKIRT)
    elif name == "cape":
        edge = [(760, 560), (930, 470), (1160, 520), (1190, 660), (1010, 800), (780, 730), (600, 860), (580, 760), (690, 680)] if beast else \
            [(850, 500), (1080, 470), (1170, 560), (1240, 690), (1060, 640), (915, 570), (800, 660), (750, 690), (790, 550)]
        pen.shape(zigzag(edge, 16), CAPE)
    return pen.done()


def truth(f):
    """関節の正解（キャンバスのピクセル）。"""
    return {k: (v[0] * SCALE, v[1] * SCALE) for k, v in f.items() if isinstance(v, tuple) and k != "size"}


def write(folder, f=BEAST, without=()):
    """レイヤーごとの PNG と、重ねた flat.png を書く。抜いた腕と刃は flat.png に入れない。"""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    flat = None
    for name in LAYERS:
        image = None if name in without else draw(f, name)
        if image is None:
            continue
        image.save(folder / f"{name}.png")
        flat = flat or Image.new("RGBA", image.size, (216, 222, 228, 255))
        if name not in ("eyes_shut", "mouth_open") and not ("grip_D" in f and name in DRAW[1:]):
            flat.alpha_composite(image)
    flat.convert("RGB").save(folder / "flat.png")
