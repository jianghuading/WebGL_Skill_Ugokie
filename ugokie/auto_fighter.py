"""Local component ranking and landmark fitting for separated side-view combat sprites."""
from __future__ import annotations

import base64
import hashlib
import io
import json
import math
import os
from pathlib import Path
import subprocess
import sys

import cv2 as cv
import numpy as np
from PIL import Image

from . import joints
from .layers import Layer

ROOT = Path(__file__).resolve().parents[1]
ROLES = ("body", "leg", "arm", "offhand", "blade")
PAD = 5


def write(file, obj):
    file.write_text(json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf8")


def norm(v):
    return float(np.linalg.norm(v))


def image_uri(image):
    stream = io.BytesIO()
    image.save(stream, "PNG")
    return "data:image/png;base64," + base64.b64encode(stream.getvalue()).decode("ascii")


def keyed(image):
    """Only key a uniform matte connected to the canvas edge. Keep enclosed whites."""
    a=np.asarray(image)
    if np.mean(a[:,:,3]<16)>.015:
        return image, "alpha"
    border=np.concatenate((a[0],a[-1],a[:,0],a[:,-1]))[:,:3]
    color=np.median(border,axis=0).astype(np.int16)
    if np.mean(np.max(np.abs(border-color),axis=1)<=6)<.985:
        raise ValueError("Use transparent PNG or a flat single-colour backdrop with clear margins")
    difference=np.max(np.abs(a[:,:,:3].astype(np.int16)-color),axis=2)
    near=difference<=12
    _,labels=cv.connectedComponents(near.astype(np.uint8))
    edge=np.unique(np.concatenate((labels[0],labels[-1],labels[:,0],labels[:,-1])))
    out=image.copy()
    exterior=np.isin(labels,edge[edge!=0])
    rim=cv.dilate(exterior.astype(np.uint8),np.ones((3,3),np.uint8))>0
    alpha=np.where(rim,np.minimum(255,difference*2),a[:,:,3])
    out.putalpha(Image.fromarray(np.where(exterior,0,alpha).astype(np.uint8)))
    return out, "edge-key"


def scan(image):
    rgba = np.asarray(image)
    mask = (rgba[:, :, 3] > 110).astype(np.uint8)
    if mask.mean() > .97:
        raise ValueError("Separate the parts on transparent pixels. No usable alpha gutters found.")
    n, labels, stats, _ = cv.connectedComponentsWithStats(mask)
    largest = int(stats[1:, 4].max(initial=0))
    found = []
    for i in range(1, n):
        x, y, w, h, area = map(int, stats[i])
        if min(w, h) < 9 or area < max(90, largest*.009):
            continue
        region = labels[y:y+h, x:x+w] == i
        v, u = np.where(region)
        r, g, b = rgba[y:y+h, x:x+w, :3][region].astype(float).T
        warm = (r > 170) & (g > 95) & (r-g > 8) & (r-b > 24)
        widths = np.maximum(1, region.sum(axis=0))
        top = u[v < .27*h].mean()/w
        low = u[v > .76*h].mean()/w
        # Interrupted silhouettes at the bottom usually denote two feet.
        holes = 0
        for row in region[int(h*.88):int(h*.97)]:
            runs = np.flatnonzero(np.diff(np.r_[0, row, 0]))
            if len(runs) >= 4 and max(np.diff(runs)[1::2]) > w*.19:
                holes += 1
        light = ((b > 130) & (g > 120) & (r > 95) & (r-b < 13)).mean()
        ends = [widths[:max(1,w//10)].mean(), widths[-max(1,w//10):].mean()]
        point = min(ends)/widths.mean()
        guard = widths.max()/widths.mean()
        if h > w:
            rows = region.sum(axis=1)
            edge = max(1, h//10)
            point = min(rows[:edge].mean(),rows[-edge:].mean())/rows.mean()
            guard = rows.max()/rows.mean()
        direction = 1 if top >= low else -1
        tip = u < .19*w if direction > 0 else u > .81*w
        tip_y = v[tip].mean()/h
        fingers = ((r[tip]>205)&(g[tip]>132)&(b[tip]>102)&(r[tip]-g[tip]>16)).mean()
        sole = region[int(.87*h):].any(axis=0).mean()
        tip_width = tip.sum()/(.19*w*h)
        found.append(dict(id=i, box=[x,y,w,h], area=area, aspect=w/h, fill=area/(w*h),
                          warm=float(warm.mean()), light=float(light), slant=float(top-low),
                          top=float(top), bottom=float(low), tip_y=float(tip_y), tip_width=float(tip_width),
                          holes=holes/h, fingers=float(fingers), sole=float(sole), point=float(point), guard=float(guard)))
    if len(found) > 512:
        raise ValueError("Too many regions. Isolate a single actor sheet.")
    return labels, found


def rank(found, override=None):
    """Use relative sizes and silhouette statistics, never absolute atlas positions."""
    override = override or {}
    choices, ranking = {}, {}
    known = {p["id"]:p for p in found}
    if any(k not in ROLES or type(i) is not int or i not in known for k,i in override.items()):
        raise ValueError("Unknown role or component number")
    if len(set(override.values())) != len(override):
        raise ValueError("Each component can be used only once")
    def select(role, score):
        options = [(round(float(score(p)),4),p["id"]) for p in found
                   if p["id"] not in choices.values() and p["id"] not in override.values()]
        options.sort(reverse=True)
        ranking[role] = [{"id":i,"score":s} for s,i in options[:5] if s > -10]
        if role in override:
            choices[role] = override[role]
        elif options and options[0][0] > -10:
            choices[role] = options[0][1]
        return known.get(choices.get(role))
    if not found:
        return {}, {}
    maxarea=max(p["area"] for p in found)
    def body_score(p):
        if not (.34 < p["aspect"] < 1.13 and p["area"] > .32*maxarea and p["fill"] > .26):
            return -100
        return (1.3*p["area"]/maxarea + min(.25,abs(p["slant"]))*4
                - 3.6*abs(p["aspect"]-.76) - p["holes"]*35 + p["fill"])
    body = select("body",body_score)
    if body is None:
        return choices,ranking
    H=body["box"][3]
    def small(p):
        return .026 < p["area"]/body["area"] < .48 and max(p["box"][2:]) < .84*H
    def weapon(p):
        aspect=max(p["aspect"],1/p["aspect"])
        if not (small(p) and 1.95 < aspect < 10 and p["guard"]>1.45 and p["point"]<.85 and p["light"]>.075):
            return -100
        return 3*p["light"]+min(3,p["guard"])-p["point"]-p["warm"]-abs(aspect-3)*.22
    select("blade",weapon)
    def leg_score(p):
        if not (small(p) and .28 < p["aspect"] < 1.15 and .26 < p["box"][3]/H < .83 and
                abs(p["slant"])>.13 and p["fill"]>.24):
            return -100
        return 1.7*abs(p["slant"])+2.6*min(.5,p["sole"])-p["tip_width"]-3*p["warm"]-abs(p["box"][3]/H-.50)*3-abs(p["aspect"]-.73)+p["tip_y"]
    select("leg",leg_score)
    def arm_score(p,closed):
        if not (small(p) and .75 < p["aspect"] < 2.45 and .19 < p["box"][2]/H < .69
                and .2 < p["fill"] < .70 and abs(p["slant"])>.04):
            return -100
        # Prefer a broader fist and a separate, extended palm.
        return (min(.15,p["warm"])*6 + 2*p["fingers"]-abs(p["aspect"]-1.24)
                -2*abs(p["box"][2]/H-.36)-abs(p["tip_y"]-(.46 if closed else .84))*1.9
                +(1 if closed else -1)*p["tip_width"]*.65 + min(abs(p["slant"]),.35))
    select("arm",lambda p:arm_score(p,True))
    select("offhand",lambda p:arm_score(p,False))
    return choices, ranking


def cut(image, labels, part, mirror):
    x,y,w,h=part["box"]
    x0,y0=max(0,x-3),max(0,y-3)
    square=(x0,y0,min(x+w+3,image.width),min(y+h+3,image.height))
    piece=image.crop(square)
    local=labels[y0:square[3], x0:square[2]]
    grown=cv.dilate((local==part["id"]).astype(np.uint8),np.ones((7,7),np.uint8))
    alpha=np.asarray(piece.getchannel("A"))
    piece.putalpha(Image.fromarray(np.where((grown>0)&((local==0)|(local==part["id"])),alpha,0).astype(np.uint8)))
    piece=piece.crop(piece.getbbox())
    return piece.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if mirror else piece


def fit_limb(piece, name):
    shape=joints.Shape(Layer(piece,(0,0,*piece.size)),piece.size)
    a,b=shape.ends()
    if name=="leg":
        start,end=sorted([a,b],key=lambda q:q[1])
    else:
        start,end=sorted([a,b],key=lambda q:-q[0])
    root,middle,distal,last=joints.limb(shape,start,end,"leg" if name=="leg" else "arm")
    if name=="leg":
        # Fit the actual support line through the heel and sole.
        mask=np.asarray(piece.getchannel("A"))>110
        xs=np.where(mask.any(axis=0))[0]
        ys=mask.shape[0]-1-mask[::-1,xs].argmax(axis=0)
        use=(xs < distal[0]+.11*piece.width)&(ys>piece.height*.72)
        slope=np.polyfit(xs[use],ys[use],1)[0] if use.sum()>4 else 0
        angle=float(np.clip(-math.atan(slope),-.55,.45))
        # Lock the boot just above the narrow ankle to avoid skinning its toe as calf.
        if abs(distal[0]-middle[0]) < .28*abs(distal[1]-middle[1]):
            distal=distal+.15*(middle-distal)
        toe=shape.canvas(shape.pixel(.86*last+.14*distal))
        return dict(rest=[root,middle,distal],toe=toe,angle=angle)
    palm=shape.canvas(shape.pixel(.46*distal+.54*last))
    return dict(rest=[root,middle,distal],hand=palm)

def nearest(mask, point):
    y,x=np.where(mask)
    if not len(x):
        raise ValueError("empty marker mask")
    i=((x+.5-point[0])**2+(y+.5-point[1])**2).argmin()
    return np.array([x[i]+.5,y[i]+.5])


def fit_body(piece):
    mask=np.asarray(piece.getchannel("A"))>110
    h,w=mask.shape
    y,x=np.where(mask)
    hx=float(np.median(x[y<.46*h]))
    # Estimate the trunk from the narrow waist, excluding detached trailing cloth.
    spans=[]
    for row in range(int(.64*h),int(.84*h)):
        edges=np.flatnonzero(np.diff(np.r_[0,mask[row],0])).reshape(-1,2)
        candidates=[(a,b) for a,b in edges if b-a>.12*w]
        if candidates:
            a,b=min(candidates,key=lambda pair:abs(sum(pair)*.5-hx))
            spans.append([b-a,(a+b)*.5])
    if not spans:
        raise ValueError("No connected torso/waist. Select a head and torso layer.")
    width,cx=np.median(sorted(spans)[:max(3,len(spans)//2)],axis=0)
    cx=.7*cx+.3*hx
    shoulder=cx+min(.32*width,.085*h)
    # A visible round shoulder cap is a stronger cue than torso proportions.
    r,g,b,a=np.asarray(piece,dtype=float).transpose(2,0,1)
    cap=(r>160)&(r-g>26)&(g>77)&(r-b>44)&(a>=128)
    shoulder_y=.623*h
    for x0,y0,ww,hh,area in cv.connectedComponentsWithStats(cap.astype(np.uint8))[2][1:]:
        if (.46*h<y0<.68*h and .05*h<hh<.14*h and .43<ww/hh<1.25
                and area>.52*ww*hh and abs(x0+ww/2-shoulder)<.095*h):
            shoulder,shoulder_y=x0+ww/2,y0+hh/2
            break
    tip=nearest(mask,[w,.85*h])
    root=nearest(mask,[cx+.15*h,.76*h])
    if norm(root-tip)<10:
        root=nearest(mask,[cx,.76*h])
    return {k:nearest(mask,v) for k,v in dict(pivot=[cx,.851*h],head=[hx,.32*h],
        neck=[hx,.527*h],shoulder=[shoulder,shoulder_y],far=[cx-.053*h,shoulder_y+5],
        tail=root,tailTip=tip).items()}


def fit_blade(piece):
    shape=joints.Shape(Layer(piece,(0,0,*piece.size)),piece.size)
    grip,tip=joints.blade(shape)
    if tip[0]>=grip[0]:
        raise ValueError("Weapon tip must point left after normalization")
    axis=joints.unit(grip-tip)
    delta=shape.points-tip
    along=delta@axis
    # The guard is a local maximum in cross section between edge and handle.
    bins=np.clip((along/norm(grip-tip)*64).astype(int),0,63)
    widths=np.bincount(bins,minlength=64)
    guard=(widths[32:60].argmax()+32.5)/64
    pick=lambda p: shape.canvas(shape.pixel(p))
    return dict(tip=pick(tip+axis*2),guard=pick(tip+(grip-tip)*guard),grip=pick(grip),
                correction=-math.atan2(axis[1],axis[0]))


def rounded(value):
    if isinstance(value,dict):
        return {k:rounded(v) for k,v in value.items()}
    if isinstance(value,(list,tuple,np.ndarray)):
        return [rounded(x) for x in value]
    return round(float(value),3)


def normalize(tile, role):
    # Keep the original aspect ratio. Only the reference scale changes.
    span={"body":390,"leg":182,"blade":178,"arm":129,"offhand":146}[role]
    ref=tile.height if role in ("body","leg") else tile.width
    size=tuple(max(1,round(z*span/ref)) for z in tile.size)
    if max(size)>1200 or min(size)<6:
        raise ValueError(f"{role}: incompatible proportions, choose a different region")
    image=Image.new("RGBA",(size[0]+2*PAD,size[1]+2*PAD))
    image.paste(tile.resize(size,Image.Resampling.LANCZOS),(PAD,PAD))
    return image


def auto_rig(image,labels,found,choices,facing,out,changes):
    by_id={p["id"]:p for p in found}
    tiles={}
    rects={}
    transforms={}
    landmarks={}
    x=0
    for role in ROLES:
        p=by_id[choices[role]]
        flip=p["slant"]<0
        tile=cut(image,labels,p,False)
        rotate=role=="blade" and tile.height>tile.width
        if rotate:
            tile=tile.transpose(Image.Transpose.ROTATE_90)
        if role=="body":
            flip=(p["top"]>.5) if facing=="auto" else facing=="right"
        if role=="blade":
            shape=joints.Shape(Layer(tile,(0,0,*tile.size)),tile.size)
            a,b=joints.blade(shape)
            flip=b[0]>a[0]
        if flip:
            tile=tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        tile=normalize(tile,role)
        tiles[role]=tile
        rects[role]=[x,0,*tile.size]
        x+=tile.width
        transforms[role]=dict(id=p["id"],rect=p["box"],rotate_ccw=90 if rotate else 0,mirror=bool(flip))
        if role=="body":
            values=fit_body(tile)
        elif role=="blade":
            values=fit_blade(tile)
        else:
            values=fit_limb(tile,role)
            chain=values["rest"]
            lengths=[norm(chain[i+1]-chain[i]) for i in range(2)]
            if min(lengths)<6:
                raise ValueError(f"{role}: limb ends are ambiguous")
            # Bound the segment ratio for foreshortened or nearly straight drawings.
            total={"leg":160,"arm":115,"offhand":125}[role]
            first=int(round(total*np.clip(lengths[0]/sum(lengths),.48,.54)))
            values["lengths"]=[first,total-first]
            if role=="leg":
                values["hips"]=[-17,18]
            else:
                v=values["hand"]-chain[2]
                if np.dot(v,chain[2]-chain[1])<=0:
                    raise ValueError(f"{role}: could not separate wrist and palm")
        landmarks[role]=rounded(values)
    for role,edits in changes.items():
        if role not in ROLES or not isinstance(edits,dict):
            raise ValueError("Invalid landmark group")
        for key,point in edits.items():
            if not (isinstance(point,list) and len(point)==2 and
                    all(type(v) in (int,float) and 0<=v<lim for v,lim in zip(point,tiles[role].size))):
                raise ValueError(f"Invalid {role} marker {key}")
            if key in ("rest.0","rest.1","rest.2") and "rest" in landmarks[role]:
                landmarks[role]["rest"][int(key[-1])]=point
            elif key in landmarks[role] and key not in ("rest","hips","lengths","correction","angle"):
                landmarks[role][key]=point
            else:
                raise ValueError(f"Unknown {role} marker {key}")
    if "blade" in changes:
        obj=landmarks["blade"]
        axis=np.subtract(obj["grip"],obj["tip"])
        obj["correction"]=-math.atan2(axis[1],axis[0])
    sheet=Image.new("RGBA",(x,max(t.height for t in tiles.values())))
    for name,tile in tiles.items():
        sheet.paste(tile,tuple(rects[name][:2]))
    sheet.save(out/"parts.png")
    rig=dict(source="parts.png",parts=rects,step=dict(body=19,leg=14,arm=12,offhand=13,blade=35),
             **landmarks,height=161,scale=1,fps=60,view=[1120,660,80],
             tolerance=dict(sole=4,reach=5,contact=10,slip=1.5),
             sequence=[["thrust",1],["slash",-1],["charge",1]])
    write(out/"rig.json",rig)
    return tiles,transforms,rig


def review(out, data, image, labels, rig=None, tiles=None, error=None, preview=True):
    pics={}
    for p in data["candidates"]:
        thumb=cut(image,labels,p,False)
        thumb.thumbnail((108,100))
        pics[p["id"]]=image_uri(thumb)
    payload=dict(data,rig=rig,tiles={k:image_uri(v) for k,v in (tiles or {}).items()},
                 pics=pics,error=error,preview=preview and not error)
    safe=json.dumps(payload,allow_nan=False).replace("<",r"\u003c")
    template=Path(__file__).with_name("auto_review.html").read_text(encoding="utf8")
    (out/"calibrate.html").write_text(template.replace("__PAYLOAD__",safe),encoding="utf8")


def inspect_image(source, out, facing="auto", override=None, changes=None, preview=True):
    with Image.open(source) as src:
        if src.width*src.height>36000000:
            raise ValueError("Use one atlas up to 36 megapixels")
        image=src.convert("RGBA")
    image,matte=keyed(image)
    labels,found=scan(image)
    choices,ranking=rank(found,override)
    warnings=[role for role,arr in ranking.items() if role not in (override or {}) and len(arr)>1 and arr[0]["score"]-arr[1]["score"]<.22]
    if len(found)>12:
        for role in ("body","arm","offhand"):
            if role not in warnings and role not in (override or {}):
                warnings.append(role)
    data=dict(source=source.name,sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
              size=image.size,matte=matte,facing=facing,candidates=found,selection=choices,ranking=ranking,review=warnings)
    write(out/"detection.json",data)
    missing=[k for k in ROLES if k not in choices]
    try:
        if missing:
            raise ValueError("Missing separated parts: "+", ".join(missing))
        tiles,data["normalization"],rig=auto_rig(image,labels,found,choices,facing,out,changes or {})
    except (ValueError,IndexError,cv.error,ArithmeticError) as exc:
        review(out,data,image,labels,error=str(exc))
        raise ValueError(f"{exc}. Review {out/'calibrate.html'}") from exc
    data["changes"]=changes or {}
    review(out,data,image,labels,rig,tiles,preview=preview)
    write(out/"detection.json",data)
    print("Selection",choices,"Review",warnings,flush=True)
    return data


def run(args):
    source=Path(args.image).resolve()
    patch={}
    if source.suffix.lower()==".json":
        try:
            patch=json.loads(source.read_text(encoding="utf-8-sig"))
            if not isinstance(patch,dict) or not isinstance(patch.get("source"),str):
                raise ValueError("Expected a calibration JSON from calibrate.html")
            name=patch["source"]
            if not name or Path(name).name!=name or Path(name).suffix.lower() not in (".png",".webp"):
                raise ValueError("Calibration must refer to an adjacent PNG or WebP")
            source=source.with_name(name)
            if not source.is_file() or hashlib.sha256(source.read_bytes()).hexdigest()!=patch.get("sha256"):
                raise ValueError("Put the unchanged source image beside this calibration file")
        except OSError as exc:
            raise ValueError(str(exc)) from exc
    out=Path(args.out).resolve() if args.out else source.with_name(source.stem+"-combat")
    if not args.out:
        for i in range(2,10000):
            if not out.exists():
                break
            out=source.with_name(source.stem+"-combat-"+str(i))
    if out.exists():
        raise ValueError("Choose a new output directory")
    try:
        if not source.is_file():
            raise ValueError("No source image at "+str(source))
        if source.suffix.lower() not in (".png",".webp"):
            raise ValueError("Expected a PNG or WebP sheet")
        if args.inspect and (args.gif or args.godot):
            raise ValueError("--inspect does not render exports")
        override=patch.get("selection",{})
        changes=patch.get("changes",{})
        facing=patch.get("facing","auto") if args.facing=="auto" else args.facing
        if not isinstance(override,dict) or not isinstance(changes,dict) or facing not in ("left","right","auto"):
            raise ValueError("Invalid calibration file")
        if facing!=patch.get("facing","auto"):
            changes.pop("body",None)
        for item in args.pick:
            role,number=item.split("=")
            override[role]=int(number)
            changes.pop(role,None)
        out.mkdir(parents=True)
        print(out,flush=True)
        inspect_image(source,out,facing,override,changes,not args.inspect)
        if args.inspect:
            return
        env=dict(os.environ,PYTHON=sys.executable)
        def call(tool,*argv):
            status=subprocess.run(["node",str(ROOT/"tools"/tool),*map(str,argv)],env=env)
            if status.returncode:
                raise ValueError(f"{tool} returned {status.returncode}. Inspect {out}")
        dest=out/"preview"
        call("fight-build.mjs",out/"rig.json",dest)
        if args.godot:
            call("fight-godot.mjs",dest,args.godot)
        if args.gif:
            call("fight-gif.cjs",dest)
    except (OSError,cv.error,Image.DecompressionBombError) as exc:
        raise ValueError(str(exc)) from exc
