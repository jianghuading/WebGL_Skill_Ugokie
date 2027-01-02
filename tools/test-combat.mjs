import {test} from 'node:test'
import assert from 'node:assert/strict'
import {solve,distance,footAt,marker,closest,gripArm,groundedLeg} from './combat-ik.mjs'
import {encode} from './ugms.mjs'
import {validate} from './combat-rig.mjs'
import fs from 'node:fs'

test('IK maintains lengths at both limits and at zero distance',()=>{
 for(const side of [-1,1])for(const end of [[0,0],[500,0],[2,2],[56,11]]){
  const [a,b,c]=solve([0,0],end,40,30,side)
  assert(Math.abs(distance(a,b)-40)<1e-6)
  assert(Math.abs(distance(b,c)-30)<1e-6)
  if(end[0]===56)assert(distance(c,end)<1e-7)
 }
})
test('planted feet remain fixed outside swing intervals',()=>{
 const steps=[[1,2,-80,22],[3,4,0,14]]
 for(let t=0;t<=5;t+=.05){
  const [x,y]=footAt(0,steps,t)
  if(t<1||t>=4)assert(x===0&&y===0)
  if(t>=2&&t<3)assert(x===-80&&y===0)
 }
 assert.deepEqual(footAt(0,steps,1.5),[-40,-22])
})
test('distal socket and visible sole calibrate independently',()=>{
 const rest=[[0,0],[0,50],[0,100]]
 const arm=gripArm(rest,[50,50],[0,0],[50,50],0,[0,110],1)
 assert(distance(arm.skin([0,110]),[50,50])<1e-6)
 const outline=[[0,110],[10,110]]
 const leg=groundedLeg({rest,lengths:[50,50],angle:.1},[0,-100],[0,0],outline)
 assert(Math.abs(Math.max(...outline.map(p=>leg.skin(p)[1])))<1e-6)
})
test('triangle markers follow deformed vertices, outside sockets fail',()=>{
 const g={uv:[[0,0],[4,0],[0,4]],tri:[0,1,2]}
 assert.deepEqual(marker(g,[[2,4],[10,4],[2,12]],[1,1]),[4,6])
 assert.deepEqual(marker(g,g.uv,[1,1]),[1,1])
 assert.throws(()=>marker(g,g.uv,[3,3]))
 assert.deepEqual(closest([5,12],[0,0],[0,10]),[0,10])
})
test('encoder rejects malformed tint rather than writing misaligned buffers',()=>{
 const format={rects:[{x:0,y:0,w:1,h:1}],width:2,height:2}
 const meta={fps:60,actions:{a:{frames:1}}}
 assert.throws(()=>encode(format,meta,({sprite})=>sprite(0,1,0,0,0,[255,255,255])),/invalid frame/)
})
test('presets reject overlapping steps, broken event times and foreign moves',()=>{
 const moves=JSON.parse(fs.readFileSync(new URL('./combat-moves.json',import.meta.url)))
 const p=[1,1],limb={lengths:[3,3],rest:[p,[1,4],[1,7]],hand:p,toe:p}
 const rig={parts:{},step:{},body:{pivot:p,neck:p,head:p,shoulder:p,far:p,tail:p,tailTip:[4,1]},
  leg:{...limb,angle:0,hips:[-1,1]},arm:limb,offhand:limb,blade:{grip:p,guard:p,tip:[5,2]},sequence:[['slash',1]],
  fps:60,scale:1,view:[600,500,50],height:50,tolerance:{reach:1,slip:1,sole:1,contact:1}}
 for(const n of ['arm','offhand','leg','blade','body']){rig.parts[n]=[0,0,10,10];rig.step[n]=8}
 validate(rig,moves)
 assert.throws(()=>validate({...rig,sequence:[['unknown',1]]},moves))
 assert.throws(()=>validate(rig,{...moves,slash:{...moves.slash,at:5}}))
 moves.slash.feet[0][1][0]=-.05
 assert.throws(()=>validate(rig,moves))
})
