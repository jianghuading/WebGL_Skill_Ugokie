import {add,sub,rot,rigid,triangulate} from './articulation.mjs'
const {sin,cos,PI,min,max}=Math
export const clamp=x=>min(1,max(0,x))
export function stride(phase,travel,duty,lift){
 if(!(duty>0&&duty<1))throw Error('invalid stance')
 const p=phase-Math.floor(phase),q=clamp((p-duty)/(1-duty))
 // Stance speed cancels root travel. Swing velocity joins both contact endpoints.
 const arc=q*q*(3-2*q)
 const tangent=(1-duty)*q*(1-q)*(1-2*q)/(1+Math.max(0,.5-duty)*14*q*(1-q))
 const x=travel*(p<=duty?p-duty/2:duty*(.5-arc)+tangent)
 return [x,lift*sin(PI*q)**2,q]
}
export function chain(pivots,root,angles){
 let parent=root
 const links=angles.map((angle,i)=>{
  const fixed=parent(pivots[i])
  const old=parent
  const fn=pt=>add(fixed,rot(sub(old(pt),fixed),angle))
  parent=fn
  return fn
 })
 return pt=>{
  let v=links[0](pt)
  for(let i=1;i<links.length;i++){
   const [x,y]=sub(pivots[i],pivots[i-1]),[u,w]=sub(pt,pivots[i])
   const k=clamp(.5+1.25*(u*x+w*y)/(x*x+y*y))
   v=add(v,sub(links[i](pt),v).map(n=>n*k))
  }
  return v
 }
}
export function skeleton(report,world){
 const bones={}
 return (name,parent,point)=>{
  if(parent&&!bones[parent])throw Error('missing parent '+parent)
  if(bones[name])throw Error('duplicate joint '+name)
  bones[name]={parent,xy:world(point)}
  if(report)report(name,bones[name])
  return point
 }
}
// Subdivide triangles with shared midpoints so ear, spine and tail weights have local influence.
export function panel(index,uv,depth=0){
 let tri=triangulate(uv)
 while(depth-->0){
  const cache=new Map(),out=[]
  function half(a,b){
   const key=min(a,b)+'/'+max(a,b)
   if(!cache.has(key))cache.set(key,uv.push(add(uv[a],uv[b]).map(v=>v/2))-1)
   return cache.get(key)
  }
  for(let i=0;i<tri.length;i+=3){
   const [a,b,c]=tri.slice(i,i+3),d=half(a,b),e=half(b,c),f=half(c,a)
   out.push(a,d,f,d,b,e,f,e,c,d,e,f)
  }
  tri=out
 }
 return {index,uv,tri}
}
export function headMotion(base,left,right,hair,earAngle,hairAngle){
 return pt=>{
  const [x,y]=pt,ear=x<(left[0]+right[0])/2?left:right
  let q=pt
  const a=clamp((ear[1]-y)/60)*clamp((68-Math.abs(x-ear[0]))/34)
  if(a)q=rigid(ear,ear,a*earAngle*(ear===left?-1:1))(q)
  const b=clamp((x-hair[0]+18)/48)*clamp((y-hair[1])/65)
  if(b)q=rigid(hair,hair,hairAngle*b)(q)
  return base(q)
 }
}
// Continuous strip across a flexing joint. Each station holds a left & right UV pair,
// the centre and transverse vector in posed space. No disconnected joint patches.
export function ribbon(mesh,index,world,stations,tint){
 const xy=[],uv=[],tri=[]
 for(const [left,right,center,lateral] of stations){
  const b=xy.length
  xy.push(world(sub(center,lateral)),world(add(center,lateral)))
  uv.push(left,right)
  if(b)tri.push(b-2,b-1,b,b,b-1,b+1)
 }
 mesh(index,xy,uv,tri,tint)
}
export function roundJoint(mesh,index,world,at,tex,r,texRadius,tint){
 const uv=[tex],xy=[world(at)],tri=[]
 for(let j=0;j<16;j++){
  const dir=2*Math.PI*j/16
  uv.push(add(tex,rot([texRadius,0],dir)))
  xy.push(world(add(at,rot([r,0],dir))))
  tri.push(0,j+1,(j+1)%16+1)
 }
 mesh(index,xy,uv,tri,tint)
}
