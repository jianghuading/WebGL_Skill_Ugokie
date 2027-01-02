"""Local drag-and-drop launcher. No image or project bytes leave this machine."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("image",nargs="?")
    parser.add_argument("--batch",action="store_true")
    parser.add_argument("--preview-only",action="store_true")
    args=parser.parse_args()
    if not args.image:
        from tkinter import Tk, filedialog
        ui=Tk()
        ui.withdraw()
        args.image=filedialog.askopenfilename(title="Ugokie · 选取原始部件图或校正文件",
            filetypes=[("PNG / WebP / JSON","*.png *.webp *.json")])
        ui.destroy()
        if not args.image:
            return 0
    src=Path(args.image).resolve()
    from ugokie.cli import main as cli
    out=src.with_name(src.stem+"-combat")
    i=1
    while out.exists():
        i+=1
        out=src.with_name(f"{src.stem}-combat-{i}")
    status=cli(["auto-fighter",str(src),"-o",str(out)])
    preview=out/"preview"
    page=preview/"index.html"
    if not page.exists():
        page=out/"calibrate.html"
    if page.exists() and not args.batch:
        import webbrowser
        webbrowser.open(page.as_uri())
    if status or args.preview_only:
        return status
    godot=os.environ.get("GODOT") or shutil.which("godot")
    failed=False
    if godot:
        failed=subprocess.call(["node",str(root/"tools/fight-godot.mjs"),str(preview),godot])!=0
    else:
        print("No GODOT configured. Keeping mesh + viewer.")
    gif=subprocess.call(["node",str(root/"tools/fight-gif.cjs"),str(preview)])
    return int(failed or gif!=0)

if __name__=="__main__":
    sys.exit(main())
