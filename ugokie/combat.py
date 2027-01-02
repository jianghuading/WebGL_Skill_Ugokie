"""Local review of drawn combat keys. Never writes rig data."""
import base64
import io
import json
from pathlib import Path
from PIL import Image

# First active key, contact key, first recovery key (one-based).
MOVES = {
    "slash": (5, 5, 7, [90,70,70,40,60,70,50,60,70,110]),
    "charge": (6, 7, 8, [90,120,120,200,330,50,120,140,120,160]),
    "kick": (5, 6, 7, [90,80,80,70,60,100,90,90,130,160]),
    "guard": (4, 5, 7, [90,70,70,160,90,80,110,90,80,120]),
    "thrust": (6, 6, 8, [90,70,80,120,50,60,110,70,90,100]),
}


def timeline(name, cfg):
    start, contact, end, default = MOVES[name]
    ms = cfg.get("ms", default)
    if not isinstance(ms, list) or not all(type(t) is int and 0 < t <= 60000 for t in ms):
        raise ValueError(f"{name}: expected positive integer ms per key")
    keys = cfg.get("keys", [start, contact, end])
    if not (isinstance(keys, list) and len(keys) == 3 and
            all(type(i) is int for i in keys) and 1 < keys[0] <= keys[1] < keys[2] <= len(ms)):
        raise ValueError(f"{name}: invalid active/contact/recovery keys")
    times = [sum(ms[:i-1]) for i in keys]
    return dict(ms=ms, keys=keys, frames=len(ms), seconds=sum(ms)/1000, loop=False,
                active_ms=[times[0], times[2]], event_ms=times[1],
                event="block" if name == "guard" else "hit",
                hits=[] if name == "guard" else [times[1]/1000])


def load(root, name):
    folder = root / name
    file = folder / "timing.json"
    cfg = json.loads(file.read_text(encoding="utf-8-sig")) if file.exists() else {}
    if not isinstance(cfg, dict):
        raise ValueError(f"{name}: expected an object")
    data = timeline(name, cfg)
    count = data["frames"]
    frames = []
    if folder.exists() and list(folder.glob("*.png")):
        if {p.name for p in folder.glob("*.png")} != {f"{i+1}.png" for i in range(count)}:
            raise ValueError(f"{name}: missing or extra PNG keys")
        frames = [Image.open(folder / f"{i+1}.png").convert("RGBA") for i in range(count)]
    else:
        atlas = Image.open(root / (name+".png")).convert("RGBA")
        cols = cfg.get("columns", 5)
        if type(cols) is not int or cols < 1 or count % cols or atlas.width % cols or atlas.height % (count//cols):
            raise ValueError(f"{name}: sheet must divide exactly into cells")
        w, h = atlas.width//cols, atlas.height//(count//cols)
        for i in range(count):
            x, y = i%cols*w, i//cols*h
            frames.append(atlas.crop((x,y,x+w,y+h)))
    w,h = frames[0].size
    ground = cfg.get("ground", h-1)
    air = cfg.get("air", [3,4,5,6,7,8] if name == "kick" and count == 10 else [])
    if type(ground) is not int or not 0 <= ground <= h or not isinstance(air,list) or any(
            type(i) is not int or not 1 <= i <= count for i in air):
        raise ValueError(f"{name}: invalid ground or air")
    notes = []
    if "ground" not in cfg:
        notes.append("请标记地面 ground，当前跳过贴地检查")
    for i, frame in enumerate(frames,1):
        alpha = frame.getchannel("A")
        box = alpha.point(lambda v: 255 if v >= 128 else 0).getbbox()
        if frame.size != (w,h) or not box or alpha.getextrema()[0] > 0:
            raise ValueError(f"{name} #{i}: inconsistent size, blank or opaque background")
        l,t,r,b = box
        if min(l,t,w-r,h-b) < 2:
            notes.append(f"#{i} 边缘可能裁切")
        if "ground" in cfg and i not in air and abs(b-1-ground)>5:
            notes.append(f"#{i} 轮廓底部距地面 {b-1-ground:+d}px，请核对脚底或特效")
        if i>1 and frames[i-2].tobytes()==frame.tobytes():
            notes.append(f"#{i} 与前帧重复")
    return dict(data,width=w,height=h,ground=ground,air=air,review=notes), frames


def run(args):
    root, out = Path(args.source), Path(args.out)
    names = args.moves or [n for n in MOVES if (root/n).is_dir() or (root/(n+".png")).exists()]
    if not names or len(set(names)) != len(names):
        raise ValueError("Expected unique action names and at least one input")
    if out.exists():
        raise ValueError("Choose a new output directory to preserve earlier reviews")
    report, images = {}, {}
    try:
        for name in names:
            report[name], frames = load(root,name)
            images[name] = []
            for frame in frames:
                buf = io.BytesIO()
                frame.save(buf,format="PNG")
                images[name].append(base64.b64encode(buf.getvalue()).decode())
        template = Path(__file__).with_name("combat.html").read_text(encoding="utf8")
        out.mkdir(parents=True)
        (out/"review.html").write_text(template.replace("__DATA__",json.dumps([report,images])), encoding="utf8")
        (out/"events.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf8")
    except OSError as e:
        raise ValueError(str(e)) from e
    print(out/"review.html", sum(len(x["review"]) for x in report.values()), "warnings")

POSES = {
    "slash": "守势、拔刀、转髋、踏步、横切、顺势延伸、沉腕、收臂、退步、守势",
    "charge": "守势、沉身、举刀、稳住、蓄满、劈下、触地、压低缓冲、提身、守势",
    "kick": "守势、助跑、离地、收膝、伸腿、靴底压盾、反弹收腿、展腿下落、屈膝着地、守势",
    "guard": "守势、抬刀、双手护柄、立刃、接招、后坐、重新撑住、放低刀、松肩、守势",
    "thrust": "守势、抽刀、收肘、压低、后脚发力、直刺到位、保持延伸、收肘、退步、守势",
}


def drawing_plan(name, count=10):
    if count not in (10, 30):
        raise ValueError("Expected 10 or 30 drawings per move")
    factor = count // 10
    start, contact, recovery, durations = MOVES[name]
    def first(i):
        return (i - 1) * factor + 1
    ms = [(j + 1) * duration // factor - j * duration // factor
          for duration in durations for j in range(factor)]
    return dict(ms=ms, keys=[first(i) for i in (start, contact, recovery)],
                columns=6 if factor == 3 else 5,
                air=list(range(first(3), first(9))) if name == "kick" else [])


def plan(args):
    out = Path(args.out)
    if out.exists():
        raise ValueError("Use a new folder for each plan")
    out.mkdir(parents=True)
    for name in args.moves or MOVES:
        folder = out/name
        folder.mkdir()
        count = getattr(args, "frames", 10)
        cfg = drawing_plan(name, count)
        contact = cfg["keys"][1]
        layout = "六列五行" if count == 30 else "五列两行"
        detail = ("每个动作节点从该组三帧的第一帧开始，另画两张连续过渡姿势，末组自然收势。"
                  "使用 ImageGen 逐格绘制，禁止复制帧或用骨骼插值替代画稿。" if count == 30 else "")
        (folder/"timing.json").write_text(json.dumps(cfg, indent=2), encoding="utf8")
        prompt = (f"以随附的已确认定稿为唯一外观参考。{args.identity}。保持朝向、头身比、持刀手、服装与武器长度一致。"
                  f"先确认起势、接触和收势的轮廓，再补齐 {count} 张独立完整姿势。按顺序每格一帧，"
                  f"透明背景，等大正方格，{layout}，保留安全边距，脚底基准一致，腾空除外。{detail}"
                  "无文字、地影、敌人或特效。刀光与受击特效单独出图。"
                  f"\n动作顺序：{POSES[name]}。第 {contact} 帧接触。"
                  "\n逐张复核握点、脚底、重心与首尾衔接。只重画有问题的帧，保持画布与锚点。")
        (folder/"prompt.txt").write_text(prompt, encoding="utf8")
    print(out)
