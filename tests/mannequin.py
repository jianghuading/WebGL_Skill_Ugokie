"""テスト用の図形だけの人形。実行時に描くので、画像ファイルはリポジトリに置かない。"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SIZE = (900, 1200)
HAIR, SHADE, SKIN, CLOTH, INK = (96, 78, 150), (70, 56, 118), (240, 214, 190), (150, 156, 168), (40, 34, 48)
ORDER = ["back_hair", "body", "skirt", "collar", "arms", "face", "eye_white", "iris", "highlight", "lash_lower",
         "lash_upper", "nose_mouth", "brows", "hair_side", "hair_front", "ahoge"]


def shapes(pen, name):
    both = lambda draw: (draw(lambda x: x), draw(lambda x: 900 - x))
    box = lambda f, x0, y0, x1, y1: (min(f(x0), f(x1)), y0, max(f(x0), f(x1)), y1)
    if name == "back_hair":
        pen.rounded_rectangle((210, 120, 690, 930), 220, fill=SHADE)
    elif name == "body":
        pen.rectangle((410, 480, 490, 620), fill=SKIN)
        pen.rounded_rectangle((300, 590, 600, 975), 50, fill=CLOTH)
    elif name == "skirt":
        pen.polygon([(320, 920), (580, 920), (640, 1175), (260, 1175)], fill=(120, 126, 140))
    elif name == "collar":
        pen.polygon([(370, 600), (530, 600), (450, 760)], fill=(214, 170, 90))
    elif name == "arms":
        both(lambda f: pen.rounded_rectangle(box(f, 190, 595, 285, 1005), 40, fill=(176, 182, 194)))
    elif name == "face":
        pen.ellipse((280, 180, 620, 514), fill=SKIN)
    elif name == "eye_white":
        both(lambda f: pen.ellipse(box(f, 330, 338, 412, 418), fill="white"))
    elif name == "iris":
        both(lambda f: pen.ellipse(box(f, 341, 341, 401, 417), fill=(60, 130, 90)))
    elif name == "highlight":
        both(lambda f: pen.ellipse(box(f, 354, 354, 372, 372), fill="white"))
    elif name == "lash_lower":
        both(lambda f: pen.arc(box(f, 338, 340, 406, 422), 40, 140, fill=INK, width=4))
    elif name == "lash_upper":
        both(lambda f: pen.arc(box(f, 318, 326, 420, 430), 200, 340, fill=INK, width=12))
    elif name == "nose_mouth":
        pen.ellipse((444, 430, 456, 440), fill=(196, 130, 110))
        pen.arc((422, 440, 478, 472), 20, 160, fill=INK, width=4)
    elif name == "brows":
        both(lambda f: pen.rectangle(box(f, 334, 290, 410, 300), fill=SHADE))
    elif name == "hair_side":
        both(lambda f: pen.rounded_rectangle(box(f, 258, 230, 312, 716), 26, fill=HAIR))
    elif name == "hair_front":
        pen.pieslice((255, 108, 645, 470), 180, 360, fill=HAIR)
    elif name == "ahoge":
        pen.ellipse((440, 56, 470, 130), fill=HAIR)


def layer(name):
    image = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    shapes(ImageDraw.Draw(image), name)
    if name in ("back_hair", "body", "skirt", "collar", "arms", "hair_side", "hair_front"):
        # 位置合わせの手がかりになる模様。乱数の種は固定。
        rng = np.random.default_rng(ORDER.index(name))
        marks = Image.new("RGBA", SIZE, (0, 0, 0, 0))
        pen = ImageDraw.Draw(marks)
        for x, y, r, v in zip(rng.integers(190, 710, 900), rng.integers(60, 1180, 900), rng.integers(2, 7, 900), rng.integers(-28, 28, 900)):
            base = image.getpixel((int(x), int(y)))
            pen.rectangle((x - r, y - r, x + r, y + r), fill=tuple(int(np.clip(c + v, 0, 255)) for c in base[:3]) + (255,))
        image = Image.composite(Image.alpha_composite(image, marks), image, image.getchannel("A"))
    return image


def write(folder):
    """パーツごとの PNG と、それを重ねた flat.jpg を書く。"""
    flat = Image.new("RGBA", SIZE, (232, 234, 240, 255))
    for name in ORDER:
        image = layer(name)
        image.save(Path(folder) / f"{name}.png")
        flat.alpha_composite(image)
    flat.convert("RGB").save(Path(folder) / "flat.jpg", quality=95)
