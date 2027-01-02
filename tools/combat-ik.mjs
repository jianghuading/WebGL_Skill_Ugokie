import {add, sub, length, rot, rigid} from './articulation.mjs'
import {clamp} from './gait.mjs'
import {limb,lattice} from './skin.mjs'
import {prune} from './alpha-grid.mjs'

export const ease=t=>clamp(t)**2*(3-2*clamp(t))
export const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t)
const dot=([x,y],[u,v])=>x*u+y*v
export const distance=(a,b)=>length(sub(a,b))
export function sample(keys,t){
 const end=keys.findIndex(k=>k[0]>=t)
 if(end<1)return keys[end===0?0:keys.length-1].slice(1)
 const [a,...p]=keys[end-1],[b,...q]=keys[end]
 return mix(p,q,ease((t-a)/(b-a)))
}

// A step can move horizontally only during the airborne interval.
export function footAt(home,steps,t){
 let x=home
 for(const [a,b,target,lift] of steps){
  if(t<=a) break
  if(t>=b){x=target;continue}
  const u=(t-a)/(b-a)
  return [x+(target-x)*ease(u),-lift*Math.sin(Math.PI*u)**2]
 }
 return [x,0]
}

// Law of cosines with both inner and outer reach limits and a stable pole.
export function solve(a,target,l,m,side){
 if(!(l>0&&m>0&&Math.abs(side)===1))throw Error('bad chain')
 const delta=sub(target,a),r=length(delta)
 const [u,v]=r>1e-7?delta.map(x=>x/r):[0,1]
 const d=Math.min(l+m-.001,Math.max(Math.abs(l-m)+.001,r))
 const x=(d*d+l*l-m*m)/(2*d),y=side*Math.sqrt(Math.max(0,l*l-x*x))
 return [a,add(a,[u*x-v*y,v*x+u*y]),add(a,[u*d,v*d])]
}

export function layers(atlas,bytes,rig){
 let offset=0
 return Object.fromEntries(atlas.rects.map(({name,w,h},i)=>{
  const pixels=bytes.subarray(offset,offset+=w*h*4)
  if(pixels.length!==w*h*4)throw Error('missing layer '+name)
  const grid=prune(lattice(i,[0,0,w,h],rig.step[name]),pixels,w,h)
  const outline=[]
  if(name==='leg'){
   for(let x=0;x<w;x++)for(let y=h-1;y>=0;y--){
    if(pixels[4*(y*w+x)+3]>=128){
     outline.push([x+.5,y+1])
     break
    }
   }
  }
  return [name,{...grid,outline}]
 }))
}

// Project a marker through the actual triangle used at render time.
const bindings=new WeakMap()
export function marker(grid,xy,p){
 let cache=bindings.get(grid)
 if(!cache){cache=new Map();bindings.set(grid,cache)}
 const key=p.join('/')
 if(!cache.has(key))cache.set(key,bindPoint(grid,p))
 return cache.get(key)(xy)
}
function bindPoint(grid,p){
 const {uv,tri}=grid
 for(let i=0;i<tri.length;i+=3){
  const [a,b,c]=tri.slice(i,i+3),[x,y]=sub(p,uv[a])
  const [u,v]=sub(uv[b],uv[a]),[s,t]=sub(uv[c],uv[a])
  const d=u*t-v*s,k=(x*t-y*s)/d,l=(y*u-x*v)/d
  if(Math.min(k,l,1-k-l)>=-1e-6)return xy=>xy[a].map((h,j)=>h*(1-k-l)+xy[b][j]*k+xy[c][j]*l)
 }
 throw Error('marker outside visible mesh '+p)
}

export function gripArm(rest,lengths,shoulder,target,handAngle,hand,pole){
 const wrist=sub(target,rot(sub(hand,rest[2]),handAngle))
 const chain=solve(shoulder,wrist,...lengths,pole)
 const axis=sub(rest[2],rest[1])
 const radius=dot(sub(hand,rest[2]),axis)/length(axis)
 if(radius<=0)throw Error('hand socket must lie beyond the wrist')
 const skin=limb(rest,chain,handAngle,25,Math.min(15,radius))
 return {chain,skin,miss:distance(chain[2],wrist)}
}

export function groundedLeg(rig,hip,foot,outline){
 const [a,b,c]=rig.rest
 const turn=rig.angle
 const bottom=Math.max(...outline.map(p=>rot(sub(p,c),turn)[1]))
 const ankle=add(foot,[0,-bottom])
 const chain=solve(hip,ankle,...rig.lengths,1)
 const stretch=distance(chain[2],ankle)
 // Preserve the sole even when an invalid art calibration exceeds reach.
 chain[2]=ankle
 const axis=sub(c,b)
 const sole=outline.reduce((u,v)=>rot(sub(u,c),turn)[1]>rot(sub(v,c),turn)[1]?u:v)
 const radius=dot(sub(sole,c),axis)/length(axis)
 const skin=limb([a,b,c],chain,turn,29,Math.max(3,Math.min(27,radius)))
 return {chain,skin,stretch}
}

export function closest(point,a,b){
 const line=sub(b,a),sq=dot(line,line)
 if(sq===0)throw Error('zero length blade')
 return mix(a,b,clamp(dot(sub(point,a),line)/sq))
}
