"""Extract only declared RGBA layers. Keep their original pixel registration."""
import json
import sys
from pathlib import Path
from PIL import Image

def pack(project, out):
    cfg = json.loads(project.read_text(encoding="utf-8-sig"))
    source = Image.open(project.parent / cfg["source"]).convert("RGBA")
    layers = []
    x = y = 4
    row = 0
    rects = []
    for name, bounds in cfg["parts"].items():
        left, top, w, h = bounds
        if not (0 < w <= 2040 and 0 < h <= 2040 and 0 <= left <= source.width-w and 0 <= top <= source.height-h):
            raise ValueError(f"{name}: invalid source region")
        tile = source.crop((left, top, left+w, top+h))
        alpha = tile.getchannel("A")
        if alpha.getextrema()[0] or not alpha.getbbox():
            raise ValueError(f"{name}: empty or opaque layer")
        if x+w+4 > 2048:
            y += row+8
            x, row = 4, 0
        rects.append(dict(name=name, x=x, y=y, w=w, h=h, original=bounds))
        layers.append(tile)
        x += w+8
        row = max(row, h)
    width = max(r["x"]+r["w"] for r in rects)+4
    height = y+row+4
    if height > 4096:
        raise ValueError("Atlas exceeds 4096 pixels")
    image = Image.new("RGBA", (width,height))
    with (out/"layers.raw").open("wb") as data:
        for rect, layer in zip(rects, layers):
            image.paste(layer, (rect["x"],rect["y"]))
            data.write(layer.tobytes())
    image.save(out/"atlas.png")
    (out/"atlas.json").write_text(json.dumps(dict(width=width,height=height,rects=rects),indent=2),encoding="utf8")

if __name__ == "__main__":
    pack(Path(sys.argv[1]),Path(sys.argv[2]))
