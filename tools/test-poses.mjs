import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const here=path.dirname(fileURLToPath(import.meta.url))
test('extract nine ordered cells and bake a two-frame UGMS clip', t=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'ugokie-poses-'))
 t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}))
 const run=(name,...args)=>execFileSync(process.execPath,[path.join(here,name+'.mjs'),...args],{cwd,stdio:'pipe',env:{...process.env,UGOKIE_KEY:'green'}})
 const raw=Buffer.alloc(300*300*3)
 for(let y=0;y<300;y++)for(let x=0;x<300;x++){
  const offset=3*(300*y+x),k=Math.floor(y/100)*3+Math.floor(x/100)
  if(x%100>=20&&x%100<40+k*4&&y%100>=15&&y%100<85)raw[offset]=250
  else raw[offset+1]=255
 }
 fs.writeFileSync(path.join(cwd,'grid.ppm'),Buffer.concat([Buffer.from('P6\n300 300\n255\n'),raw]))
 run('poses','atlas','grid.ppm')
 const read=file=>fs.readFileSync(path.join(cwd,file))
 const {rects}=JSON.parse(read('atlas.json'))
 assert.equal(rects.length,9)
 assert.ok(rects.every(({w,h},i)=>h===488&&(!i||w>rects[i-1].w)))
 fs.writeFileSync(path.join(cwd,'motion.mjs'),'export function animate({sprite,f}){sprite(f,100)}')
 fs.writeFileSync(path.join(cwd,'meta.json'),JSON.stringify({fps:30,actions:{idle:{frames:2}}}))
 run('pose-bake','atlas.json','motion.mjs','meta.json','demo')
 const data=read('demo.mesh')
 assert.equal(data.toString('ascii',0,4),'UGMS')
 const start=8+data.readUInt32LE(4)
 assert.deepEqual(JSON.parse(data.subarray(8,start)).idle,[[0,4,6],[92,4,6]])
 assert.equal(data.length,start+184)
 assert.equal(data.readFloatLE(start+4),0)
 assert.equal(data.readFloatLE(start+20),100)
})
import {joint,segment,triangulate,cycle,length,sub} from './articulation.mjs'
test('two-bone reach, mirrored pole and exact endpoint mapping',()=>{
 for(const side of [-1,1]){
  const a=[0,0],b=[6,0],m=joint(a,b,5,5,side)
  assert.deepEqual(m,[3,4*side])
  const transform=segment([1,2],[1,6],m,b)
  assert.ok(length(sub(transform([1,6]),b))<1e-6)
 }
 assert.deepEqual(joint([0,0],[12,0],5,5),[6,0])
 assert.equal(triangulate([[0,0],[4,0],[2,1],[4,4],[0,4]]).length,9)
 const keys=[[0,3,1],[.4,2,5],[.8,4,2]]
 assert.deepEqual(cycle(keys,0),cycle(keys,1))
})
test('60 Hz meshes retain elapsed time, hit events and loop boundary',t=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'ugokie-rate-'))
 t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}))
 const write=(file,data)=>fs.writeFileSync(path.join(cwd,file),JSON.stringify(data))
 write('atlas.json',{width:32,height:32,rects:[{x:0,y:0,w:16,h:16}]})
 write('meta.json',{fps:30,actions:{run:{loop:true,seconds:16/30},hit:{loop:false,seconds:1,hits:[.42]}}})
 fs.writeFileSync(path.join(cwd,'anim.mjs'),'export function animate({t,mesh}){mesh(0,[[t,0],[1,0],[1,1]],[[0,0],[16,0],[16,16]],[0,1,2])}')
 execFileSync(process.execPath,[path.join(here,'pose-bake.mjs'),'atlas.json','anim.mjs','meta.json','demo','60'],{cwd})
 const meta=JSON.parse(fs.readFileSync(path.join(cwd,'demo.json')))
 assert.equal(meta.fps,60)
 assert.equal(meta.actions.run.frames,32)
 assert.equal(meta.actions.hit.frames,61)
 assert.deepEqual(meta.actions.hit.hits,[.42])
 const data=fs.readFileSync(path.join(cwd,'demo.mesh'))
 const start=8+data.readUInt32LE(4)
 const table=JSON.parse(data.subarray(8,start))
 assert.equal(data.readFloatLE(start+table.hit[60][0]),1)
})
import {grounded} from './articulation.mjs'
test('body contacts stay fixed through breathing with an overhanging tuft',()=>{
 for(let j=0;j<240;j++){
  const calls=[]
  grounded({mesh:(i,xy)=>calls.push(xy),rects:[{w:100,h:120}]},0,[[0,100],[50,100,100],[100,100,100]],1,50,6*Math.sin(j*Math.PI/120),(x,y)=>[0,100-y])
  assert.deepEqual(calls[0].at(-2),[0,0])
  assert.equal(calls[1].at(-1)[1],0)
 }
})
import {stride,skeleton,chain,ribbon} from './gait.mjs'
test('gait support cancels root travel and wraps continuously',()=>{
 for(const duty of [.16,.58,.62]){
  const travel=204
  for(let n=0;n<100;n++){
   const p=duty*n/100,[x,lift]=stride(p,travel,duty,32)
   assert.ok(Math.abs(x-p*travel+travel*duty/2)<1e-6)
   assert.equal(lift,0)
  }
  assert.deepEqual(stride(0,travel,duty,32),stride(1,travel,duty,32))
  assert.ok(Math.abs(stride(.999999,travel,duty,32)[0]-stride(0,travel,duty,32)[0])<.001)
 }
})
test('articulated chain and seam strip',()=>{
 const identity=p=>p
 const mark=skeleton(null,identity)
 mark('root',null,[0,0])
 assert.throws(()=>mark('elbow','missing',[0,1]))
 const control=chain([[0,0],[1,0]],identity,[0,Math.PI/2])
 assert.ok(length(sub(control([2,0]),[1,1]))<1e-6)
 ribbon((i,xy,uv,tri)=>{assert.equal(xy.length,6);assert.equal(tri.length,12)},0,identity,[0,1,2].map(y=>[[0,y],[2,y],[1,y],[1,0]]))
})
import {lattice,limb} from './skin.mjs'
test('bind a transparent limb continuously through wrist rotation',()=>{
 const rest=[[0,0],[0,40],[0,80]]
 const pose=[[0,0],[0,40],[-40,40]]
 const skin=limb(rest,pose,.3)
 for(const [i,pt] of rest.entries())assert.ok(length(sub(skin(pt),pose[i]))<1e-7)
 const grid=lattice(0,[-5,0,5,100],5)
 assert.equal(grid.uv.length,63)
 assert.ok(grid.uv.map(skin).flat().every(Number.isFinite))
 assert.ok(length(sub(skin([2,79.999]),skin([2,80.001])))<.01)
})
import {follow,follower} from './follow.mjs'
import {prune} from './alpha-grid.mjs'
test('follower pins roots, limits motion and wraps a warmed loop',()=>{
 const pts=Array.from({length:60},(_,i)=>[7*Math.cos(i*Math.PI/30),9*Math.sin(i*Math.PI/30)])
 const a=follow(pts,{limit:3}),b=follow(pts.concat(pts),{limit:3})
 assert.ok(a.flat().every(v=>Number.isFinite(v)&&Math.abs(v)<=3))
 assert.ok(Math.max(...a.flat())>.1)
 assert.ok(a.every((v,i)=>length(sub(v,b[i+60]))<.0001))
 const transform=follower(p=>p,[0,0],[0,35],.04,.015,1)
 assert.deepEqual(transform([0,0]),[0,0])
 assert.ok(length(sub(transform([0,35]),[0,35]))>1)
})
test('transparent mesh pruning retains silhouettes and valid indices',()=>{
 const rgba=Buffer.alloc(64*64*4);rgba[4*(32*64+32)+3]=255
 const full=lattice(1,[0,0,63,63],6),compact=prune(full,rgba,64,64)
 assert.ok(compact.uv.length<full.uv.length)
 assert.ok(compact.tri.every(i=>i>=0&&i<compact.uv.length))
})
