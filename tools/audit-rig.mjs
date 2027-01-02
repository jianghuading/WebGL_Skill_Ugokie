// Usage: node audit-rig.mjs rigs.json [--fighter]
// Frame format: model -> action -> [{bone: {parent: string|null, xy:[x,y]}}]
import fs from 'node:fs'
import assert from 'node:assert/strict'
const data=JSON.parse(fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''))
const required=['root','pelvis','lumbar','chest','neck','head',...['L','R'].flatMap(s=>['shoulder','elbow','wrist','hand','hip','knee','ankle','toe'].map(k=>k+s))]
let count=0,total=0
for(const [model,clips] of Object.entries(data))for(const [act,frames] of Object.entries(clips)){
 const tag=model+'/'+act
 assert(Array.isArray(frames)&&frames.length,tag+' empty')
 const keys=Object.keys(frames[0]).sort()
 assert(keys.length,tag+' empty rig')
 if(process.argv.includes('--fighter'))for(const name of required)assert(keys.includes(name),tag+' missing '+name)
 for(const [i,f] of frames.entries()){
  assert.deepEqual(Object.keys(f).sort(),keys,tag+' changed joints '+i)
  for(const name of keys){
   const {xy,parent}=f[name],pos=tag+' '+i+' '+name
   assert(Array.isArray(xy)&&xy.length===2&&xy.every(Number.isFinite),pos+' invalid point')
   assert.equal(parent,frames[0][name].parent,pos+' changed parent')
   const seen=new Set()
   for(let cur=name;cur!=null;cur=f[cur].parent){
    assert(Object.hasOwn(f,cur)&&!seen.has(cur),pos+' missing or cyclic parent '+cur)
    seen.add(cur)
   }
   if(process.argv.includes('--fighter'))assert(seen.has('root'),pos+' disconnected')
  }
 }
 count++;total+=frames.length
 console.log(tag,frames.length,'frames',keys.length,'bones')
}
assert(total>0)
console.log('Checked',count,'tracks',total,'frames')
