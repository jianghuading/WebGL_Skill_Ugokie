"""Build a single, self-contained viewer using the Python standard library."""
from base64 import b64encode
import json
from pathlib import Path

root = Path(__file__).resolve().parent
html = (root / "index.html").read_text(encoding="utf-8")
marker = "const embedded=null"
if html.count(marker) != 1:
    raise ValueError("Missing embedded asset marker")
assets = {}
for pattern in ("art/*.png", "clips/*.gz"):
    for file in sorted(root.glob(pattern)):
        assets[file.relative_to(root).as_posix()] = b64encode(file.read_bytes()).decode("ascii")
if len(assets) != 43:
    raise ValueError("Expected 7 images and 18 pairs of motion and metadata files")
output = root / "lila-offline.html"
output.write_text(html.replace(marker, "const embedded=" + json.dumps(assets)), encoding="utf-8")
print(output)
