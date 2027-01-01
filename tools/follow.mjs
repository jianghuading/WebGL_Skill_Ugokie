// Evaluate a damped follower offline; replaying the same frame is deterministic.
import {add,sub,rot} from './articulation.mjs'
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
export function follow(points,{fps=60,loop=true,hz=3.5,damping=.76,limit=6,drag=.32}={}){
 const n=points.length,w=2*Math.PI*hz,steps=Math.max(2,Math.ceil(5*w/fps)),dt=1/(steps*fps)
 if(!n||fps<=0||hz<=0||damping<=0||limit<=0)throw Error('invalid spring')
 const sample=i=>points[loop?(i%n+n)%n:clamp(i,0,n-1)]
 const out=[],x=[0,0],v=[0,0]
 const warm=loop?Math.ceil(14*fps/(w*damping)):0
 for(let i=-warm;i<n;i++){
  const a=sample(i-1),b=sample(i),c=sample(i+1)
  for(let axis=0;axis<2;axis++){
   const speed=(c[axis]-a[axis])*fps*.5
   const accel=(c[axis]+a[axis]-2*b[axis])*fps*fps
   const drive=clamp(-accel-drag*w*speed,-w*w*limit*2,w*w*limit*2)
   for(let k=0;k<steps;k++){
    v[axis]+=(drive-w*w*x[axis]-2*w*damping*v[axis])*dt
    x[axis]+=dt*v[axis]
   }
  }
  if(i>=0)out.push(x.map(z=>limit*Math.tanh(z/limit)))
 }
 return out
}
// Pinned two-bone chain. Project onto root-tip axis so the attachment stays fixed.
export function follower(parent,root,tip,angle,flex,lift){
 const line=sub(tip,root),sq=line[0]**2+line[1]**2
 if(!sq)throw Error('zero length follower')
 const mid=add(root,line.map(v=>v*.53))
 return pt=>{
  const v=sub(pt,root)
  const s=clamp((v[0]*line[0]+v[1]*line[1])/sq,0,1)
  const weight=s*s*(3-2*s)
  const q=add(mid,rot(sub(pt,mid),flex*clamp((s-.45)/.55,0,1)))
  const target=add(root,rot(sub(q,root),angle*weight))
  return parent(add(target,[0,lift*weight]))
 }
}
