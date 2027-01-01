// Atlas-space polygons and planar two-link inverse kinematics.
export const add=([a,b],[x,y])=>[a+x,b+y]
export const sub=([a,b],[x,y])=>[a-x,b-y]
export const length=([x,y])=>Math.hypot(x,y)
export const rot=([x,y],r)=>[x*Math.cos(r)-y*Math.sin(r),y*Math.cos(r)+x*Math.sin(r)]
export const rigid=(pivot,at,r=0)=>point=>add(at,rot(sub(point,pivot),r))
export function segment(a,b,start,end){
 const [x,y]=sub(b,a),[u,v]=sub(end,start),d=x*x+y*y
 if(!d)throw Error('zero length bone')
 const r=Math.atan2(v,u)-Math.atan2(y,x),factor=Math.hypot(u,v)/Math.sqrt(d)
 return point=>{
  const [i,j]=sub(point,a),k=(i*x+j*y)/d*(factor-1)
  return add(start,rot([i+k*x,j+k*y],r))
 }
}
export function joint(a,b,l,m,side=1){
 const [x,y]=sub(b,a),d=Math.hypot(x,y)
 if(!d)return add(a,[0,side*l])
 const q=Math.max(.04,Math.min(.96,(d*d+l*l-m*m)/(2*d*d)))
 const h=Math.sqrt(Math.max(0,l*l-q*q*d*d))/d*side
 return add(a,[x*q-y*h,y*q+x*h])
}
export function triangulate(points){
 const cross=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x)
 const sign=Math.sign(points.reduce((s,p,i)=>s+cross([0,0],p,points[(i+1)%points.length]),0))
 const result=[],ring=points.map((_,i)=>i)
 while(ring.length>3){
  const j=ring.findIndex((b,i)=>{
   const a=ring.at(i-1),c=ring[(i+1)%ring.length]
   if(sign*cross(points[a],points[b],points[c])<=0)return false
   return !ring.some(k=>k!==a&&k!==b&&k!==c&&[[a,b],[b,c],[c,a]].every(([s,e])=>sign*cross(points[s],points[e],points[k])>=0))
  })
  if(j<0)throw Error('invalid polygon '+JSON.stringify(points))
  result.push(ring.at(j-1),ring[j],ring[(j+1)%ring.length]);ring.splice(j,1)
 }
 return result.concat(ring)
}
export function cycle(keys,phase){
 const p=phase-Math.floor(phase),i=keys.findLastIndex(k=>k[0]<=p),n=keys.length
 const key=j=>keys[(j+n)%n],a=key(i),b=key(i+1),u=(p-a[0])/((b[0]||1)-a[0])
 return a.slice(1).map((v,k)=>{
  const d=key(i-1)[k+1],w=b[k+1],e=key(i+2)[k+1]
  return v+.5*u*(w-d+u*(2*d-5*v+4*w-e+u*(3*(v-w)+e-d)))
 })
}
// Skinned spine for secondary motion on full-body keys. Lower vertices stay anchored.
export function secondary({mesh,rects},i,height,anchor,x,y,tint,angle,twist){
 const {w,h}=rects[i],scale=height/h
 const coords=[],tex=[],tri=[]
 const pivot=[anchor*w,h*.68],neck=[anchor*w,h*.47]
 const spine=rigid(pivot,pivot,angle),head=rigid(neck,neck,twist)
 for(let j=0;j<=10;j++){
  const weight=Math.min(1,Math.max(0,(.92-j/10)*4))
  for(let k=0;k<=4;k++){
   const u=k*w/4,v=j*h/10,q=[u,v],point=spine(j<5?head(q):q)
   coords.push([x+scale*(u+weight*(point[0]-u)-pivot[0]),y+scale*(h-v-weight*(point[1]-v))])
   tex.push(q)
   if(j*k){const b=j*5+k;tri.push(b-6,b-5,b,b-6,b,b-1)}
  }
 }
 mesh(i,coords,tex,tri,tint)
}
// Contact-anchored resting poses. Boundary follows the seam under a foreground appendage.
// Every column supplies [x, supporting Y, optional seam Y]. Separate the overhang before curling it.
export function grounded({mesh,rects},index,columns,scale,origin,breath,curl){
 const {w,h}=rects[index]
 if(columns[0][0]!==0||columns.at(-1)[0]!==w)throw Error('support columns must span the sprite')
 function patch(cols,rows,front){
  const xy=[],uv=[],tri=[]
  for(let j=0;j<=rows;j++)for(let k=0;k<cols.length;k++){
   const [x,base,seam=h]=cols[k],v=j/rows
   const y=front?seam+(h-seam)*v:seam*v
   const lift=Math.max(0,1-y/(base*.84))
   const [dx,dy]=front?curl(x,y):[0,0]
   xy.push([(x-origin+dx)*scale,(base-y-dy+lift*breath)*scale])
   uv.push([x,y])
   const n=xy.length-1,d=cols.length
   if(j&&k)tri.push(n-d-1,n-d,n,n-d-1,n,n-1)
  }
  mesh(index,xy,uv,tri)
 }
 patch(columns,14,false)
 const first=columns.findIndex(c=>c.length===3)
 if(first>=0)patch(columns.slice(first),10,true)
}
