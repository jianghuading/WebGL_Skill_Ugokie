// Bake authored pose timelines to the ugokie UGMS format.
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const [atlasFile,animationFile,metadataFile,out]=process.argv.slice(2)
import {encode} from './ugms.mjs'
const atlas=JSON.parse(fs.readFileSync(atlasFile))
const meta=JSON.parse(fs.readFileSync(metadataFile))
const {animate}=await import(pathToFileURL(path.resolve(animationFile)))
const target=Number(process.argv[6]||meta.fps)
if(!Number.isFinite(target)||target<=0)throw Error('invalid frame rate')
if(target!==meta.fps){
 for(const info of Object.values(meta.actions))info.frames=Math.max(1,Math.round(info.seconds*target)+(info.loop?0:1))
 meta.fps=target
}
fs.writeFileSync(out+'.mesh',encode(atlas,meta,animate))
meta.size=[atlas.width,atlas.height]
fs.writeFileSync(out+'.json',JSON.stringify(meta,null,2))
