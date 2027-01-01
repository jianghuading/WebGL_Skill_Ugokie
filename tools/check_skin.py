"""Validate palette-swap atlases and optional baked socket tracks."""
import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageChops


def check_atlas(base, variant):
    with Image.open(base) as original, Image.open(variant) as skin:
        if original.size != skin.size:
            raise ValueError(f"atlas size changed: {original.size} -> {skin.size}")
        a = original.convert("RGBA").getchannel("A")
        b = skin.convert("RGBA").getchannel("A")
        if a.getbbox() is None:
            raise ValueError("empty reference atlas")
        box = ImageChops.difference(a, b).getbbox()
        if box:
            raise ValueError(f"alpha changed inside {box}")
        return original.size


def check_tracks(actions, tracks, selected=None):
    names = list(actions) if selected is None else selected
    if not names:
        raise ValueError("no actions to check")
    total = 0
    for name in names:
        if name not in actions or name not in tracks:
            raise ValueError(f"missing action or socket track: {name}")
        rows = tracks[name]
        count = actions[name]["frames"]
        if not isinstance(rows, list) or not rows or len(rows) != count:
            raise ValueError(f"{name}: expected {count} socket frames")
        for index, row in enumerate(rows):
            if (not isinstance(row, list) or not row or len(row) != len(rows[0])
                    or any(type(x) not in (int, float) or not math.isfinite(x) for x in row)):
                raise ValueError(f"{name}: invalid socket data at frame {index}")
        total += len(rows)
    return total


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("original", type=Path)
    parser.add_argument("variant", type=Path)
    parser.add_argument("--clip", type=Path, help="pose-bake metadata JSON")
    parser.add_argument("--sockets", type=Path, help="model -> action -> frames JSON")
    parser.add_argument("--model", help="override clip name")
    parser.add_argument("--action", action="append", help="repeat to check a subset")
    args = parser.parse_args()
    if bool(args.clip) != bool(args.sockets) or ((args.model or args.action) and not args.clip):
        parser.error("socket checks require both --clip and --sockets")
    try:
        size = check_atlas(args.original, args.variant)
        print(f"{size[0]}x{size[1]}: identical alpha")
        if args.clip:
            clip = json.loads(args.clip.read_text(encoding="utf-8-sig"))
            tracks = json.loads(args.sockets.read_text(encoding="utf-8-sig"))
            model = args.model or clip["name"]
            count = check_tracks(clip["actions"], tracks[model], args.action)
            print(f"{model}: {count} socket frames checked")
    except (OSError, ValueError, KeyError, TypeError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
