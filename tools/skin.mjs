// Bind one unbroken limb to its upper, lower and distal bones.
// Joint centres are shared, and UVs stay contiguous through bends.
import {rot,sub,add,segment,rigid,length} from './articulation.mjs'
import {clamp} from './gait.mjs'
const {atan2,cos,sin,PI}=Math
const angle=([x,y])=>atan2(y,x)
const delta=r=>atan2(sin(r),cos(r))
export function lattice(index,[x,y,r,b],step=9){
 const uv=[],tri=[],cols=Math.ceil((r-x)/step),rows=Math.ceil((b-y)/step)
 for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++){
  const n=uv.length
  uv.push([x+k*(r-x)/cols,y+j*(b-y)/rows])
  if(j*k){const a=n-cols-2;tri.push(a,a+1,n,a,n,n-1)}
 }
 return {uv,tri,index}
}
export function limb(rest,pose,distalAngle,flex=19,tipFlex=12){
 const [a,b,c]=rest,[A,B,C]=pose
 const upper=segment(a,b,A,B),lower=segment(b,c,B,C),tip=rigid(c,C,distalAngle)
 function bind(pivot,origin,direction,radius,first,second,turn){
  const axis=direction.map(n=>n/length(direction))
  return point=>{
   const v=sub(point,pivot)
   const s=clamp(.5+(v[0]*axis[0]+v[1]*axis[1])/(2*radius))
   if(s===0)return first(point)
   if(s===1)return second(point)
   const w=s*s*(3-2*s)
   const v1=rot(sub(first(point),origin),w*turn)
   const v2=rot(sub(second(point),origin),-(1-w)*turn)
   return add(origin,add(v1,sub(v2,v1).map(x=>x*w)))
  }
 }
 const r1=angle(sub(B,A))-angle(sub(b,a))
 const r2=angle(sub(C,B))-angle(sub(c,b))
 const arm=bind(b,B,sub(c,a),flex,upper,lower,delta(r2-r1))
 return bind(c,C,sub(c,b),tipFlex,arm,tip,delta(distalAngle-r2))
}
