// Transparent sprite sheet to a padded game atlas. No game or character dependencies.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
const ff=process.env.FFMPEG || 'ffmpeg'
function video(args,input){
 return execFileSync(ff,['-loglevel','error','-y',...args],{input,maxBuffer:128<<20})
}
const [dest,...files]=process.argv.slice(2)
const W=2048, tile=512, cols=6, width=cols*tile, height=Math.ceil(files.length*9/cols)*tile
if(!files.length || height>4096)throw Error('Usage: node poses.mjs output_prefix sheet1.png [sheet2.png ... up to five square 3x3 sheets]')
const atlas=Buffer.alloc(width*height*4), rects=[]
for(const file of files){
 const pix=video(['-i',file,'-vf','scale=2048:2048:flags=lanczos','-pix_fmt','rgba','-f','rawvideo','-'])
 const suppliedAlpha=process.env.UGOKIE_ALPHA==='1'||pix[3]===0
 if(!suppliedAlpha&&process.env.UGOKIE_KEY!=='green')throw Error('Expected transparency. Prefer EnjakuAI cutout. For selected green key fallback set UGOKIE_KEY=green.')
 const mask=new Uint8Array(W*W), stack=new Int32Array(W*W), groups=[]
 for(let i=0;i<mask.length;i++){
  const p=i*4, r=pix[p],g=pix[p+1],b=pix[p+2],d=g-Math.max(r,b)
  let a=suppliedAlpha?pix[p+3]:Math.min(pix[p+3],Math.max(0,Math.min(255,Math.round((215-d)*1.28))))
  if(!suppliedAlpha&&a<35)a=0
  pix[p+3]=a
  if(!suppliedAlpha&&d>0)pix[p+1]=Math.max(r,b)
  if(a>4) mask[i]=1
 }
 for(let i=0;i<mask.length;i++)if(mask[i]){
  let l=W,t=W,r=0,b=0,n=1
  mask[i]=0;stack[0]=i
  for(let j=0;j<n;j++){
   const p=stack[j],x=p%W,y=p>>11
   l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y)
   for(const q of [p-W,p+W,p-1,p+1])if(mask[q]){stack[n++]=q;mask[q]=0}
  }
  if(n>6000)groups.push({l,t,r,b,n,points:stack.slice(0,n)})
 }
 if(groups.length!==9)throw Error(file+' expected 9 separate silhouettes: '+JSON.stringify(groups.map(({points,...box})=>box)))
 groups.sort((a,b)=>(a.t+a.b)-(b.t+b.b))
 for(let row=0;row<3;row++)for(const {l,t,r,b,points} of groups.slice(row*3,row*3+3).sort((a,b)=>a.l+a.r-b.l-b.r)){
  const w=r-l+1,h=b-t+1,scale=488/Math.max(w,h),sw=Math.round(w*scale),sh=Math.round(h*scale)
  const crop=Buffer.alloc(w*h*4)
  for(const i of points)crop.writeUInt32LE(pix.readUInt32LE(4*i),4*((i>>11)-t)*w+4*(i%W-l))
  const rgba=video(['-f','rawvideo','-s',w+'x'+h,'-pix_fmt','rgba','-i','-','-vf','scale='+sw+':'+sh+':flags=lanczos','-f','rawvideo','-pix_fmt','rgba','-'],crop)
  const k=rects.length,x=k%cols*tile+12,y=Math.floor(k/cols)*tile+12
  for(let j=0;j<sh;j++)rgba.copy(atlas,4*((y+j)*width+x),4*j*sw,4*(j+1)*sw)
  rects.push({x,y,w:sw,h:sh})
 }
}
atlas.writeUInt32LE(0xffffffff,0)
for(let j=height-10;j<height;j++)atlas.fill(255,4*(width*j),4*(width*j+10))
const png=video(['-f','rawvideo','-s',width+'x'+height,'-pix_fmt','rgba','-i','-',
 '-frames:v','1','-c:v','png','-f','image2pipe','-'],atlas)
fs.writeFileSync(dest+'.png',png)
fs.writeFileSync(dest+'.json',JSON.stringify({width,height,rects,white:[5,height-5]},null,2))
