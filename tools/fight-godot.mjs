import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const [folder,exe=process.env.GODOT]=process.argv.slice(2)
if(!folder||!exe)throw Error('node fight-godot.mjs output-folder godot-executable')
const input=path.resolve(folder),target=path.join(input,'godot')
const tools=path.dirname(fileURLToPath(import.meta.url))
const engine=path.resolve(tools,'../godot')
const meta=JSON.parse(fs.readFileSync(path.join(input,'Fighter.json'),'utf8'))
if(fs.existsSync(target))throw Error('Choose a fresh build. Godot project already exists.')
fs.mkdirSync(target)
for(const name of ['project.godot','view.tscn','clip.gd','verify.gd','view.gd'])
 fs.copyFileSync(path.join(engine,'review',name),path.join(target,name))
fs.copyFileSync(path.join(input,'Fighter.json'),path.join(target,'Fighter.json'))
function run(...args){
 const log=execFileSync(exe,['--headless','--path',target,'--quit-after','10',...args],{encoding:'utf8',windowsHide:true,timeout:60000})
 console.log(log)
 if(args.includes('res://verify.gd')&&!log.includes('Verified all actions'))throw Error('Verification did not finish')
}
run('--script',path.join(engine,'pack_clip.gd'),'--',path.join(input,'Fighter.mesh'),
 path.join(input,'atlas.png'),'res://Fighter.res','res://clip.gd',String(meta.fps))
run('--script','res://verify.gd')
run()
