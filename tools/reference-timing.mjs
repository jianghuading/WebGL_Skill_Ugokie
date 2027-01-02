// Convert a reference exposure sheet to a fixed-rate, inclusive one-shot timeline.
import {readFileSync} from 'node:fs'
const [file, rate='60'] = process.argv.slice(2)
if (!file) throw Error('Usage: node tools/reference-timing.mjs exposures.json [fps]')
const {ms, events={}}=JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const fps=Number(rate)
if (![fps,...ms].every(n=>Number.isSafeInteger(n)&&n>0)||!Array.isArray(ms)||!ms.length)
  throw Error('Expected positive integer fps and exposure durations in ms')
const frame=t=>Math.ceil(t*fps/1000)
let end=0
const exposures=ms.map((duration,i)=>{
  const start=end
  end+=duration
  return {pose:i+1,start,duration,firstSample:frame(start),samples:frame(end)-frame(start)}
})
const cues=Object.fromEntries(Object.entries(events).map(([name,pose])=>{
  if(!Number.isInteger(pose)||!exposures[pose-1]) throw Error('Invalid one-based pose for '+name)
  const {start,firstSample}=exposures[pose-1]
  return [name,{ms:start,sample:firstSample}]
}))
console.log(JSON.stringify({fps,durationMs:end,framesIncludingEndpoint:frame(end)+1,cues,exposures},null,2))
