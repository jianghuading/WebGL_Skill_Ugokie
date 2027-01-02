// Local, frame-indexed export. Use only with a trusted fight-build output.
const {chromium}=require('playwright-core')
const {GIFEncoder,quantize,applyPalette}=require('gifenc')
const path=require('node:path'),fs=require('node:fs')
const {pathToFileURL}=require('node:url')

async function run(){
 const [folder,...requested]=process.argv.slice(2)
 if(!folder)throw Error('node fight-gif.cjs output-dir [duel thrust ...]')
 const meta=JSON.parse(fs.readFileSync(path.join(folder,'Fighter.json'),'utf8'))
 const names=requested.length?requested:Object.keys(meta.actions)
 const file=name=>path.join(folder,name+'.gif')
 for(const name of names){
  if(!/^[a-z][a-z0-9_]*$/.test(name)||!Object.hasOwn(meta.actions,name))throw Error('Unknown action '+name)
  if(fs.existsSync(file(name)))throw Error('Refusing to overwrite '+file(name))
 }
 const browser=await chromium.launch({channel:process.env.UGOKIE_BROWSER||'chrome',args:['--enable-unsafe-swiftshader']})
 try{
  const page=await browser.newPage()
  const url=pathToFileURL(path.resolve(folder,'index.html')).href
  await page.route('**/*',route=>route.request().url()===url?route.continue():route.abort())
  await page.goto(url)
  await page.waitForSelector('nav button')
  for(const name of names){
   await page.locator('nav button[value="'+name+'"]').click()
   const gif=GIFEncoder()
   const {frames,seconds}=meta.actions[name]
   const count=Math.min(frames,Math.round(seconds*30))
   for(let i=0;i<count;i++){
    const [width,height,encoded]=await page.evaluate(frame=>{
     const slider=document.querySelector('#seek')
     slider.value=frame;slider.dispatchEvent(new Event('input'))
     const src=document.querySelector('#stage')
     if(src.getContext('webgl').getError())throw Error('WebGL draw error')
     const dst=document.createElement('canvas')
     dst.width=660;dst.height=Math.round(src.height*dst.width/src.width)
     const c=dst.getContext('2d')
     c.fillStyle='#1d2a3b';c.fillRect(0,0,dst.width,dst.height)
     c.drawImage(src,0,0,dst.width,dst.height)
     const data=c.getImageData(0,0,dst.width,dst.height).data
     let text=''
     for(let j=0;j<data.length;j+=16384)text+=String.fromCharCode(...data.subarray(j,j+16384))
     return [dst.width,dst.height,btoa(text)]
    },Math.round(i*seconds*meta.fps/count))
    const rgba=new Uint8Array(Buffer.from(encoded,'base64'))
    const palette=quantize(rgba,256)
    if(palette.length<4)throw Error(name+' blank frame '+i)
    const time=j=>Math.round(j*seconds*100/count)*10
    gif.writeFrame(applyPalette(rgba,palette),width,height,{palette,delay:time(i+1)-time(i)})
   }
   gif.finish();fs.writeFileSync(file(name),gif.bytes(),{flag:'wx'})
   console.log(name,count,seconds)
  }
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
