import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {gzipSync} from 'node:zlib'
import {encode} from './ugms.mjs'
import {compose,validate} from './combat-rig.mjs'
import {layers} from './combat-ik.mjs'

const here=path.dirname(fileURLToPath(import.meta.url))
const [file,folder,custom]=process.argv.slice(2)
if(!file||!folder)throw Error('node fight-build.mjs rig.json new-directory [moves.json]')
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))
const rig=read(file),moves=read(custom||path.join(here,'combat-moves.json'))
validate(rig,moves)
const out=n=>path.join(folder,n)
if(fs.existsSync(folder))throw Error('Choose an unused output folder')
fs.mkdirSync(folder,{recursive:true})
execFileSync(process.env.PYTHON||'python',[path.join(here,'pack-layers.py'),file,folder],{stdio:'inherit'})
const atlas=read(out('atlas.json')),grids=layers(atlas,fs.readFileSync(out('layers.raw')),rig)
fs.unlinkSync(out('layers.raw'))
const {animate,tracks,report,meta}=compose(rig,grids,moves)
const mesh=encode(atlas,meta,animate)
meta.size=[atlas.width,atlas.height]
const write=(name,data)=>fs.writeFileSync(out(name),JSON.stringify(data,null,2))
fs.writeFileSync(out('Fighter.mesh'),mesh)
fs.writeFileSync(out('tracks.json'),JSON.stringify(tracks))
execFileSync(process.execPath,[path.join(here,'audit-rig.mjs'),out('tracks.json'),'--fighter'],{stdio:'inherit'})
const warnings=[]
for(const [name,stats] of Object.entries(report)){
 for(const [k,v] of Object.entries(stats)){
  if(v>(rig.tolerance[k]??.01))warnings.push(name+' '+k+' '+v.toFixed(2)+' px')
  stats[k]=+v.toFixed(3)
 }
}
write('Fighter.json',meta)
write('checks.json',{report,warnings})
console.table(report)
let template=fs.readFileSync(path.join(here,'fight-review.html'),'utf8')
if(fs.existsSync(path.join(folder,'..','calibrate.html'))){
 template=template.replace('</header>','<a style="color:#83edcf" href="../calibrate.html">原图校准</a></header>')
}
const data=Buffer.from(JSON.stringify({meta,report,warnings,tracks}))
fs.writeFileSync(out('index.html'),template.replace('ATLAS_BASE64',fs.readFileSync(out('atlas.png')).toString('base64')).replace('MESH_BASE64',gzipSync(mesh).toString('base64')).replace('DATA_BASE64',gzipSync(data).toString('base64')))
console.log(out('index.html'))
if(warnings.length){console.warn(warnings);process.exitCode=2}
