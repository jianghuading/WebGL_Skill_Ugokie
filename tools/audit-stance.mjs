// Inspect explicitly designated grounded moves with a shared ready pose.
// node tools/audit-stance.mjs meta.json rigs.json idle original-feet.json [other-feet.json ...]
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [metaFile,rigFile,ready,...files]=process.argv.slice(2)
assert(ready&&files.length,'Provide metadata, rig file, ready action and at least one ground scan.')
const read=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const {name,fps,actions}=read(metaFile),lib=read(rigFile)[name],rest=lib[ready][0]
const scans=files.map(read)
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const epsilon=.01, pixels=2
let count=0,hits=0
assert(Number.isFinite(fps)&&fps>0)
const grip=rest.grip&&rest.bladeTip?distance(rest.grip.xy,rest.bladeTip.xy):null
for(const [move,info] of Object.entries(actions)){
 const samples=lib[move]
 assert(samples?.length===info.frames&&samples.length>0,move+' frame count')
 for(const scan of scans)assert(scan[move]?.length===samples.length,move+' incomplete sole scan')
 for(const [k,b] of Object.entries(rest)){
  for(const frame of info.loop?[samples[0]]:[samples[0],samples.at(-1)]){
   assert(distance(frame[k].xy,b.xy)<=epsilon,move+' seam '+k)
  }
 }
 for(const [i,f] of samples.entries()){
  if(grip!==null)assert(Math.abs(distance(f.grip.xy,f.bladeTip.xy)-grip)<=epsilon,move+' grip drift '+i)
  for(const [j,scan] of scans.entries()){
   const pair=scan[move][i]
   assert(Array.isArray(pair)&&pair.length===2&&pair.every(Number.isFinite),move+' bad sole sample '+i)
   assert(Math.abs(Math.max(...pair))<=pixels,files[j]+' '+move+' lost support or penetrated floor at '+i)
  }
 }
 let last=-1
 for(const time of info.hits??[]){
  const at=Math.ceil(time*fps-1e-8)
  assert(Number.isFinite(time)&&time>=0&&time<=info.seconds&&at>last&&at<samples.length,move+' invalid or merged hit '+time)
  last=at;hits++
 }
 count+=samples.length
}
console.log(name,Object.keys(actions).length,'moves,',count,'samples,',hits,'hit cues,',files.length,'ground scans. Passed.')
