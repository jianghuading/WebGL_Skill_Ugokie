// Shared UGMS encoder. Callers supply the timeline, atlas and already sampled counts.
export function encode({rects,width,height,white},meta,animate){
const table={},buffers=[]
let offset=0
for(const [action,info] of Object.entries(meta.actions)){
 const entries=table[action]=[]
 for(let f=0;f<info.frames;f++){
  const xy=[],uv=[],colors=[],indices=[]
  function quad(points,tex,color){
   let base=xy.length/2
   for(const [x,y] of points)xy.push(x,y)
   for(const [u,v] of tex)uv.push(u/width,v/height)
   for(let i=0;i<4;i++)colors.push(...(Array.isArray(color[0])?color[i]:color))
   indices.push(base,base+1,base+2,base,base+2,base+3)
  }
  function sprite(index,h,anchor=.5,x=0,y=0,tint=[255,255,255,255]){
   const {x:u,y:v,w:a,h:b}=rects[index],w=h*a/b,l=x-anchor*w
   quad([[l,y],[l+w,y],[l+w,y+h],[l,y+h]],[[u,v+b],[u+a,v+b],[u+a,v],[u,v]],tint)
  }
  const solid=(points,color)=>quad(points,Array(4).fill(white),color)
  function mesh(index,points,tex,tri,tint=[255,255,255,255]){
   const r=rects[index],base=xy.length/2
   if(points.length!==tex.length||tri.length%3)throw Error('bad mesh')
   for(let j=0;j<points.length;j++){
    xy.push(...points[j]);uv.push((r.x+tex[j][0])/width,(r.y+tex[j][1])/height);colors.push(...tint)
   }
   for(const k of tri){
    if(!Number.isInteger(k)||k<0||k>=points.length)throw Error('bad index')
    indices.push(base+k)
   }
  }
  animate({mesh,rects,action,f,t:f/meta.fps,phase:f/info.frames,info,meta,sprite,solid})
  const n=xy.length/2
  if(colors.length!==4*n||uv.length!==2*n||!n||n>2500||![...xy,...uv,...colors].every(Number.isFinite))throw Error(action+' invalid frame '+f)
  const bin=Buffer.concat([Buffer.from(new Float32Array(xy).buffer),Buffer.from(new Float32Array(uv).buffer),Buffer.from(colors),Buffer.from(new Uint16Array(indices).buffer)])
  entries.push([offset,n,indices.length]);offset+=bin.length;buffers.push(bin)
 }
}
const header=Buffer.from(JSON.stringify(table)),start=Buffer.alloc(8)
start.write('UGMS');start.writeUInt32LE(header.length,4)
return Buffer.concat([start,header,...buffers])
}
