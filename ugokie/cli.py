"""python -m ugokie <command> ...   （--help を参照）"""
from __future__ import annotations

import argparse
import base64
import functools
import html
import http.server
import json
import os
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from . import expressions
from .bake import bake
from .fighter import import_fighter
from .layers import Layer, contact_sheet, load_rgba
from .parts import PAIRS, ROLES, base_name, poses_of, read_psd, to_parts
from .providers import PROVIDERS, ProviderError
from .rig import compare, restack, write_rig
from .split import ArmPose, NeedsNames, Splitter, flatten

ROOT = Path(__file__).resolve().parent.parent


def pairs(items, flag: str) -> dict:
    out = {}
    for item in items or []:
        name, _, value = item.partition("=")
        if not name.isidentifier() or not value or name in out:
            raise ValueError(f"{flag} takes NAME=VALUE, once per name; got {item!r}")
        out[name] = value
    return out


def finish(raw, size, out: Path, name: str, source=None, editor=None, stiff_arms=False) -> None:
    drawings = {}
    if isinstance(source, dict):
        drawings = {pose: flatten(path).resize(tuple(size), Image.Resampling.LANCZOS) for pose, path in source.items()}
    parts = to_parts(raw, size, drawings=drawings, stiff_arms=stiff_arms)
    expressions.add(parts, out / "raw" / "expressions", editor)
    rig = write_rig(parts, size, out, name)
    contact_sheet([(k, v.image) for k, v in parts.items()], out / "contact.jpg")
    # 腕のポーズごとに 1 枚、またはポーズなしで 1 枚だけ。
    sources = source if isinstance(source, dict) else {(poses_of(parts) or [None])[0]: source}
    restack(parts, size).save(out / "restack.png")
    for pose, picture in sources.items():
        if picture is None:
            continue
        flat = restack(parts, size, pose)
        drawn = flatten(picture)
        if drawn.size != tuple(size):
            drawn = drawn.resize(tuple(size), Image.Resampling.LANCZOS)
        difference = compare(drawn, flat, out / (f"compare-{pose}.jpg" if pose else "compare.jpg"))
        print(f"[check] {pose or 'picture'}: mean colour difference on the character: {difference:.1f} / 255 (under ~8 is close)")
    missing = [p for p in ("back_hair", "body", "face", "eye_white_L", "eye_white_R", "iris_L", "iris_R",
                           "lash_upper_L", "lash_upper_R", "mouth_line", "hair_front")
               if p not in parts and not (p == "body" and "top" in parts)]
    print(f"[done] {len(rig['parts'])} parts -> {out / 'rig.json'}")
    if missing:
        print(f"[check] missing parts: {', '.join(missing)}")
    print(f"[next] look at {out / 'contact.jpg'}" + (f" and the compare pictures" if source is not None else ""))


def art_editor(a):
    if not a.expressions:
        return None
    PROVIDERS["grsai-isolate"].key()  # キーがなければ、料金が発生する前に知らせる
    return PROVIDERS["grsai-isolate"].edit


def cmd_split(a) -> None:
    out, editor = Path(a.out), art_editor(a)
    splitter = Splitter(a.image, out, PROVIDERS[a.provider])
    pictures, raised, props = pairs(a.pose, "--pose"), pairs(a.raised, "--raised"), pairs(a.prop, "--prop")
    for given in (*raised, *props):
        if given not in pictures:
            raise ValueError(f'"{given}" has no --pose picture')
    if any(side not in ("L", "R") for side in raised.values()):
        raise ValueError("--raised takes the character's own side: NAME=L or NAME=R")
    for name, path in pictures.items():
        if not Path(path).is_file():
            raise ValueError(f"No such picture for pose {name}: {path}")
    poses = [ArmPose(n, path, raised.get(n), props.get(n)) for n, path in pictures.items()]
    raw = splitter.run(cloth=a.cloth, poses=poses)
    out.mkdir(parents=True, exist_ok=True)
    (out / "split.json").write_text(json.dumps(splitter.report, ensure_ascii=False, indent=1), encoding="utf-8")
    finish(raw, splitter.source.size, out, a.name or Path(a.image).stem, pictures or a.image, editor, a.stiff_arms)


def cmd_folder(a) -> None:
    """パーツ名を付けた全キャンバスサイズの PNG。例：face.png、back_hair.png、brows.png。"""
    raw, size = {}, None
    for path in sorted(Path(a.folder).glob("*.png")):
        name = path.stem
        if base_name(name) not in ROLES and base_name(name) not in PAIRS and name != "nose_mouth":
            print(f"[skip] {path.name}: not a part name")
            continue
        image = load_rgba(path)
        size = size or image.size
        if image.size != size:
            raise SystemExit(f"{path.name} is {image.size}, expected {size}: every PNG must be full canvas")
        raw[name] = Layer(image, (0, 0, *size))
    if not raw:
        raise SystemExit("No part PNGs found. Names: " + ", ".join(sorted(set(ROLES) | set(PAIRS))))
    finish(raw, size, Path(a.out), a.name or Path(a.folder).name, a.source, art_editor(a), a.stiff_arms)


def cmd_fighter(a) -> None:
    out = Path(a.out)
    rig = import_fighter(a.folder, out, a.name, a.source, a.joints, a.style, a.facing)
    kind = rig["skeleton"]
    print(f"[done] {len(rig['parts'])} parts, {len(kind['bones'])} bones, {kind['style']} facing {kind['facing']} -> {out / 'rig.json'}")
    print(f"[next] look at {out / 'joints.jpg'}; correct a joint with --joints joints.json, for example "
          '{"lower_N": [412, 530]}')


def cmd_bake(a) -> None:
    actions = [v for v in (a.actions or "").split(",") if v]
    bake(a.rig, a.out, a.name, a.height, a.fps, a.texture, actions, a.preview, a.strip or (), a.every, a.godot, a.project, a.script)


def cmd_psd(a) -> None:
    raw, size = read_psd(a.psd)
    finish(raw, size, Path(a.out), a.name or Path(a.psd).stem, a.source, art_editor(a), a.stiff_arms)


def cmd_providers(_) -> None:
    for p in PROVIDERS.values():
        ready = "ready" if os.environ.get(p.env) else f"needs {p.env}"
        print(f"{p.id:<16} {ready:<28} {p.note}")
    print(f"{'(PSD file)':<16} {'ready':<28} See-through or hand-made layers: use import-psd")


PAGE = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{name}</title>
<style>
body {{ margin: 0; min-height: 100dvh; display: grid; place-items: center; background: #f1f2f5; }}
@media (prefers-color-scheme: dark) {{ body {{ background: #17181d; }} }}
ugokie-character {{ height: 96dvh; max-width: 100vw; }}
</style>
<ugokie-character src="{src}" label="{name}"></ugokie-character>
{scripts}
</html>
"""


def cmd_export(a) -> None:
    """ウェブサイトに置くフォルダー、またはダブルクリックで開ける 1 ファイルを書き出す。"""
    path, engine = Path(a.rig), ROOT / "engine" / "dist" / "ugokie.js"
    rig = json.loads(path.read_text(encoding="utf-8"))
    name, out = html.escape(rig["name"], quote=True), Path(a.out)
    files = {p["file"]: (path.parent / p["file"]).resolve() for p in rig["parts"]}
    if any(path.parent.resolve() not in f.parents for f in files.values()):
        raise ValueError("rig.json points outside its own folder")
    if a.single:
        for part in rig["parts"]:
            data = base64.b64encode(files[part["file"]].read_bytes()).decode()
            part["file"] = f"data:image/{Path(part['file']).suffix[1:]};base64,{data}"
        text = json.dumps(rig, ensure_ascii=False).replace("<", "\\u003c")
        scripts = f'<script type="application/json" id="rig">{text}</script>\n' \
                  f'<script type="module">\n{engine.read_text(encoding="utf-8")}</script>'
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(PAGE.format(name=name, src="#rig", scripts=scripts), encoding="utf-8")
    else:
        for file, source in files.items():
            (out / file).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, out / file)
        shutil.copyfile(engine, out / "ugokie.js")
        (out / "rig.json").write_text(json.dumps(rig, ensure_ascii=False), encoding="utf-8")
        page = PAGE.format(name=name, src="rig.json", scripts='<script type="module" src="ugokie.js"></script>')
        (out / "index.html").write_text(page, encoding="utf-8")
    print(f"[done] {out}")


def cmd_serve(a) -> None:
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    class Server(http.server.ThreadingHTTPServer):
        request_queue_size = 128  # ページは全パーツを一度に要求する

    with Server(("127.0.0.1", a.port), handler) as server:
        print(f"http://127.0.0.1:{a.port}/studio/?rig=../examples/enjaku-chan/rig.json", flush=True)
        server.serve_forever()


def main(argv=None) -> int:
    top = argparse.ArgumentParser(prog="ugokie", description="One illustration -> a layered puppet that moves in the browser")
    sub = top.add_subparsers(dest="command", required=True)
    p = sub.add_parser("split", help="split a flat illustration with a layer model (paid API calls)")
    p.add_argument("image")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("-p", "--provider", choices=list(PROVIDERS), default="atlas-nb3")
    p.add_argument("--name")
    p.add_argument("--cloth", action="store_true", help="also separate skirt, legs and ribbons (one more call)")
    p.add_argument("--pose", action="append", metavar="NAME=PICTURE",
                   help="arm pose, resting pose first; the engine knows actions for wave and hold (one call each)")
    p.add_argument("--raised", action="append", metavar="NAME=L|R", help="the character's own arm that waves in this pose")
    p.add_argument("--prop", action="append", metavar="NAME=WORDS", help="what the hands hold in this pose")
    p.set_defaults(run=cmd_split)
    p = sub.add_parser("import-folder", help="build a rig from full-canvas PNG layers")
    p.add_argument("folder")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("--source", help="flat original, for the comparison picture")
    p.add_argument("--name")
    p.set_defaults(run=cmd_folder)
    p = sub.add_parser("import-psd", help="build a rig from a layered PSD (See-through names work)")
    p.add_argument("psd")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("--source")
    p.add_argument("--name")
    p.set_defaults(run=cmd_psd)
    for p in (sub.choices[n] for n in ("split", "import-folder", "import-psd")):
        p.add_argument("--expressions", action="store_true", help="have closed eyes, smiling eyes and an open mouth drawn in "
                       "the art's own style (three Grsai calls, kept for later runs); simple shapes are painted otherwise")
        p.add_argument("--stiff-arms", action="store_true", help="keep everything on the arms still; for a wide prop that "
                       "would otherwise sway like a sleeve")
    p = sub.add_parser("import-fighter", help="build a fighter with a skeleton from full-canvas PNG layers (torso, head, "
                       "leg_N, leg_F, arm_N, weapon_N, ...; _N is the limb nearer to the viewer, _F the farther one)")
    p.add_argument("folder")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("--source", help="flat original, for the comparison picture")
    p.add_argument("--name")
    p.add_argument("--style", choices=("beast", "upright"), help="beast fights on all fours; found from the drawing by default")
    p.add_argument("--facing", choices=("left", "right"), help="found from the drawing by default")
    p.add_argument("--joints", metavar="JOINTS.JSON", help='corrections in canvas pixels, named as in joints.jpg: '
                   '{"lower_N": [412, 530]}; kept for later runs, null returns to the measured place')
    p.set_defaults(run=cmd_fighter)
    p = sub.add_parser("bake", help="all fighting actions as one texture and ready triangles for a game (needs Node.js)")
    p.add_argument("rig")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("--name", help="name of the files; the name in rig.json by default")
    p.add_argument("--height", type=float, default=280, help="height of the body standing upright, in game units (280)")
    p.add_argument("--fps", type=float, default=30)
    p.add_argument("--texture", type=int, default=2048, metavar="PIXELS", help="largest side of the texture (2048)")
    p.add_argument("--actions", metavar="A,B", help="only these actions")
    p.add_argument("--preview", metavar="SHEET.JPG", help="a few frames of every action in one picture")
    p.add_argument("--strip", action="append", metavar="ACTION", help="one action large, frame by frame, as NAME-ACTION.jpg")
    p.add_argument("--every", type=int, default=1, metavar="N", help="with --strip: only every Nth frame, and the hits")
    p.add_argument("--godot", metavar="PROGRAM", help="Godot console program: also write NAME.res")
    p.add_argument("--project", metavar="FOLDER", help="with --godot: the project that will load NAME.res")
    p.add_argument("--script", metavar="RES://CLIP.GD", help="with --godot: Resource script that exports frames and atlas")
    p.set_defaults(run=cmd_bake)
    p = sub.add_parser("providers", help="list the layer models and whether their key is set")
    p.set_defaults(run=cmd_providers)
    p = sub.add_parser("export", help="files for a website: a folder, or one HTML file with --single")
    p.add_argument("rig")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("--single", action="store_true")
    p.set_defaults(run=cmd_export)
    p = sub.add_parser("serve", help="open the studio locally")
    p.add_argument("--port", type=int, default=8765)
    p.set_defaults(run=cmd_serve)
    from . import combat
    p = sub.add_parser("combat", help="review generated combat keys and export event timing")
    p.add_argument("source")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("--moves", nargs="+", choices=list(combat.MOVES))
    p.set_defaults(run=combat.run)
    p = sub.add_parser("combat-plan", help="draft drawing prompts and key timings locally")
    p.add_argument("--identity", required=True, help="appearance, facing, weapon and hand")
    p.add_argument("-o", "--out", required=True)
    p.add_argument("--moves", nargs="+", choices=list(combat.MOVES))
    p.add_argument("--frames", type=int, choices=(10, 30), default=10, help="drawings per move, preserving event times")
    p.set_defaults(run=combat.plan)
    p = sub.add_parser("auto-fighter", help="local parts atlas to calibrated rig and offline combat preview")
    p.add_argument("image")
    p.add_argument("-o", "--out")
    p.add_argument("--facing", choices=["auto", "left", "right"], default="auto")
    p.add_argument("--pick", action="append", default=[], metavar="ROLE=ID")
    p.add_argument("--inspect", action="store_true")
    p.add_argument("--godot", metavar="PROGRAM")
    p.add_argument("--gif", action="store_true")
    from . import auto_fighter
    p.set_defaults(run=auto_fighter.run)
    a = top.parse_args(argv)
    try:
        a.run(a)
    except NeedsNames as e:
        print(f"[name the layers]\n{e}")
        return 3
    except (ProviderError, ValueError, RuntimeError) as e:
        print(f"[error] {e}", file=sys.stderr)
        return 1
    return 0
