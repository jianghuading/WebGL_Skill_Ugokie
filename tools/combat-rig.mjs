import {add,rigid} from './articulation.mjs'
import {follow,follower} from './follow.mjs'
import {sample,footAt,gripArm,groundedLeg,marker,distance,mix,closest} from './combat-ik.mjs'

const mul=(p,s)=>p.map(x=>x*s)
const ms=x=>Math.round(x*1000)/1000
const valid=(ok,msg)=>{if(!ok)throw Error(msg)}
const ordered=(list,width)=>Array.isArray(list)&&list.every((row,i)=>
 Array.isArray(row)&&row.length===width&&row.every(Number.isFinite)&&(!i||list[i-1][0]<row[0]))

export function validate(rig,moves){
 valid(Number.isInteger(rig.fps)&&rig.fps>=24&&rig.fps<=120,'invalid fps')
 valid(rig.scale>0&&Number.isFinite(rig.scale),'invalid scale')
 valid(rig.view[2]<rig.view[1]&&rig.view.length===3&&rig.view.every(v=>Number.isFinite(v)&&v>0),'invalid viewport')
 valid(rig.height>0&&Number.isFinite(rig.height),'invalid hip height')
 valid(Object.keys(rig.parts).length===5,'expected five named regions')
 valid(moves.guard&&Array.isArray(rig.sequence)&&rig.sequence.length<=32,'missing guard or invalid sequence')
 const check=(name,point)=>{
  const [,,w,h]=rig.parts[name]
  valid(Array.isArray(point)&&point.length===2&&point.every(Number.isFinite)&&
   point[0]>=0&&point[1]>=0&&point[0]<w&&point[1]<h,'invalid '+name+' marker '+point)
 }
 for(const key of ['pivot','neck','head','shoulder','far','tail','tailTip'])check('body',rig.body[key])
 for(const key of ['grip','guard','tip'])check('blade',rig.blade[key])
 valid(Number.isFinite(rig.blade.correction??0),'invalid blade angle')
 for(const name of ['arm','leg','offhand']){
  const part=rig[name]
  valid(part.rest.length===3&&part.lengths.length===2&&part.lengths.every(n=>Number.isFinite(n)&&n>1),'invalid limb '+name)
  for(const pt of part.rest)check(name,pt)
  for(let i=1;i<3;i++)valid(distance(part.rest[i],part.rest[i-1])>1,'collapsed rest bone '+name)
  check(name,name==='leg'?part.toe:part.hand)
 }
 valid(Number.isFinite(rig.leg.angle)&&rig.leg.hips.length===2&&rig.leg.hips.every(Number.isFinite),'invalid leg calibration')
 valid(distance(rig.body.tail,rig.body.tailTip)>1&&distance(rig.blade.tip,rig.blade.guard)>1,'invalid tail or blade')
 valid(moves.home?.length===2&&moves.home.every(Number.isFinite),'invalid stance')
 valid(moves.idle.length===9&&moves.idle.every(Number.isFinite),'invalid rest pose')
 for(const name of ['arm','offhand','leg','body','blade']){
  valid(Number.isFinite(rig.step[name])&&rig.step[name]>=3,'invalid grid '+name)
  valid(rig.parts[name]?.length===4&&rig.parts[name].every(Number.isInteger),'missing part '+name)
 }
 for(const key of ['reach','slip','sole','contact'])valid(Number.isFinite(rig.tolerance[key])&&rig.tolerance[key]>=0,'invalid tolerance '+key)
 for(const [name,m] of Object.entries(moves)){
  if(name==='idle'||name==='home')continue
  valid(/^[a-z][a-z0-9_]*$/.test(name)&&!['duel','constructor'].includes(name),'invalid action '+name)
  valid(Number.isFinite(m.duration)&&m.duration<=30&&m.at*rig.fps>=1&&(m.duration-m.at)*rig.fps>=1,'invalid duration '+name)
  valid(ordered([[-m.at,...moves.idle],...m.keys,[m.duration-m.at,...moves.idle]],10),'invalid keys '+name)
  valid(m.feet.length===2&&m.feet.every((steps,j)=>ordered(steps,4)&&steps.every(([a,b,x,h],i)=>
   a>=-m.at&&b>a&&h>0&&b<=m.duration-m.at&&(!i||a>=steps[i-1][1])&&
   (i<steps.length-1||x===moves.home[j]))),'invalid foot track '+name)
  if(m.kick){
   valid(ordered(m.kick,4)&&m.kick.length>=2,'invalid kick')
   const [a,b,x]=m.feet[0][0]
   valid(m.kick[0][0]===a&&m.kick.at(-1)[0]===b&&m.kick.at(-1)[1]===x,'kick and support intervals disagree')
  }
 }
 valid(rig.sequence.length>0&&rig.sequence.every(([n,d])=>Object.hasOwn(moves,n)&&!['idle','guard','home'].includes(n)&&!moves[n].kick&&Math.abs(d)===1),'bad duel sequence')
}

function pose(rig,moves,name,t){
 const m=moves[name],s=rig.scale
 const [x,y,lean,fx,fy,blade,wrist,ox,oy]=sample([[-m.at,...moves.idle],...m.keys,[m.duration-m.at,...moves.idle]],t)
 const feet=m.feet.map((steps,i)=>{
  const [x,y]=footAt(moves.home[i],steps,t)
  return [x*s,y*s,rig.leg.angle]
 })
 if(m.kick&&t>=m.kick[0][0]&&t<=m.kick.at(-1)[0]){
  const keys=m.kick.map(row=>row.slice())
  keys[0]=[keys[0][0],moves.home[0],0,rig.leg.angle]
  keys[keys.length-1]=[keys.at(-1)[0],m.feet[0][0][2],0,rig.leg.angle]
  const [x,y,r]=sample(keys,t)
  feet[0]=[x*s,y*s,r]
 }
 return {root:[-x*s,y*s-rig.height],lean,grip:[fx*s,fy*s],free:[ox*s,oy*s],blade,wrist,feet}
}

function render(rig,g,p,lag,world,tint,emit){
 const body=rig.body,base=rigid(body.pivot,p.root,p.lean)
 const tail=follower(base,body.tail,body.tailTip,lag[1]*.006,lag[0]*.003,lag[1]*.36)
 const skin=q=>tail(rigid(body.neck,body.neck,Math.min(1,Math.max(0,(body.neck[1]-q[1])/(65*rig.scale)))*(-p.lean*.32+.003*lag[0]))(q))
 const bones={},mark=(id,parent,q)=>{bones[id]={parent,xy:world(q)};return q}
 const metrics={reach:0,sole:0,grip:0,feet:[]}
 function draw(name,fn,shade=1){
  const grid=g[name],points=grid.uv.map(fn)
  if(emit)emit(grid.index,points.map(world),grid.uv,grid.tri,tint.map((x,i)=>i===3?255:Math.round(shade*x)))
  return q=>marker(grid,points,q)
 }
 mark('root',null,[p.root[0],0]);mark('pelvis','root',p.root)
 mark('lumbar','pelvis',base(mix(body.pivot,body.neck,.33)))
 mark('chest','lumbar',base(mix(body.pivot,body.neck,.72)))
 mark('neck','chest',skin(body.neck));mark('head','neck',skin(body.head))
 mark('tail','pelvis',skin(body.tail));mark('tailTip','tail',skin(body.tailTip))
 for(const j of [1,0]){
  const [x,y,angle]=p.feet[j],side=j?'L':'R'
  const hip=add(p.root,[rig.leg.hips[j],-2])
  const leg=groundedLeg({...rig.leg,angle},hip,[x,y],g.leg.outline)
  const point=draw('leg',leg.skin,j?.72:1)
  mark('hip'+side,'pelvis',hip);mark('knee'+side,'hip'+side,leg.chain[1])
  mark('ankle'+side,'knee'+side,leg.chain[2]);mark('toe'+side,'ankle'+side,point(rig.leg.toe))
  if(leg.stretch>metrics.reach){metrics.reach=leg.stretch;metrics.limb='leg'+side}
  if(y===0){
   const sole=Math.max(...g.leg.outline.map(q=>point(q)[1]))
   metrics.sole=Math.max(metrics.sole,Math.abs(sole))
   metrics.feet[j]=world(point(rig.leg.toe))
  }
 }
 function arm(name,side,origin,offset,angle){
  const art=rig[name],S=skin(origin)
  const a=gripArm(art.rest,art.lengths,S,add(S,offset),angle,art.hand,-1)
  const hand=marker(g[name],g[name].uv.map(a.skin),art.hand)
  if(a.miss>metrics.reach){metrics.reach=a.miss;metrics.limb=name}
  mark('shoulder'+side,'chest',S);mark('elbow'+side,'shoulder'+side,a.chain[1])
  mark('wrist'+side,'elbow'+side,a.chain[2]);mark('hand'+side,'wrist'+side,hand)
  if(name==='arm'){
   const b=rig.blade,weapon=draw('blade',rigid(b.grip,hand,p.blade+(b.correction??0)))
   const grip=mark('grip','handR',weapon(b.grip))
   mark('guard','grip',weapon(b.guard));mark('tip','grip',weapon(b.tip))
   metrics.grip=distance(hand,grip)
  }
  draw(name,a.skin,name==='arm'?1:.81)
 }
 arm('offhand','L',body.far,p.free,0)
 draw('body',skin)
 arm('arm','R',body.shoulder,p.grip,p.wrist)
 return {bones,metrics}
}

export function compose(rig,g,moves){
 validate(rig,moves)
 const fps=rig.fps,tracks={},report={},actions={},plans={}
 const solo=Object.keys(moves).filter(n=>n!=='idle'&&n!=='home')
 const spec=n=>({n,count:Math.round(moves[n].duration*fps),at:Math.round(moves[n].at*fps)})
 for(const n of solo)plans[n]=[{...spec(n),dir:1}]
 plans.duel=rig.sequence.map(([n,dir])=>({...spec(n),dir}))
 // Fit the attacking tip to the opposing blade at contact, once per stance.
 const atRest=(n,dir)=>render(rig,g,pose(rig,moves,n,0),[0,0],([x,y])=>[dir*x,-y],[],null).bones
 const {tip,guard}=atRest('guard',-1)
 const gaps=plans.duel.map(({n})=>{
  const a=atRest(n,1).tip.xy
  const q=(a[1]-guard.xy[1])/(tip.xy[1]-guard.xy[1])
  valid(q>=0&&q<=1,n+' blade misses guard vertically')
  return mix(guard.xy,tip.xy,q)[0]-a[0]
 })
 const gap=rig.spacing??(Math.min(...gaps)+Math.max(...gaps))/2
 valid(Number.isFinite(gap)&&gap>0,'bad spacing')
 for(const [name,plansForAction] of Object.entries(plans)){
  const duel=name==='duel',actors=duel?2:1,frames=[],events=[]
  for(const {n,dir,count,at} of plansForAction){
   const index=frames.length+at
   events.push({frame:index,time:index/fps,type:duel||n==='guard'?'block':'hit',move:n,dir})
   for(let i=0;i<count;i++){
    const t=(i-at)/fps
    const pair=[pose(rig,moves,n,t),pose(rig,moves,'guard',t)]
    frames.push(duel&&dir<0?pair.reverse():pair)
   }
  }
  const ticks=frames.length
  if(!duel)frames.push(frames[0])
  const count=frames.length
  actions[name]={peakFrame:{},frames:count,seconds:ticks/fps,loop:duel,label:duel?'攻防对练':moves[name].label,
   hits:events.filter(e=>e.type==='hit').map(e=>e.time),blocks:events.filter(e=>e.type==='block').map(e=>e.time),events}
  plans[name]=Array.from({length:actors},(_,i)=>{
   const lag=follow(frames.slice(0,ticks).map(p=>p[i].root),{fps,hz:3.1,damping:.76,limit:14*rig.scale})
   if(!duel)lag.push(lag[0])
   const id=i?'B':'A'
   tracks[id]??={};tracks[id][name]=[]
   return {lag,frames:frames.map(p=>p[i]),track:tracks[id][name],last:[]}
  })
  report[name]={grip:0,sole:0,slip:0,reach:0,contact:0}
 }
 function animate({action,f,mesh}){
  const list=plans[action],stats=report[action]
  const record=(k,v)=>{
   if(!Number.isFinite(v))throw Error(action+' invalid metric '+k+' frame '+f)
   if(v>stats[k]){
    stats[k]=v
    actions[action].peakFrame[k]=f
   }
  }
  const states=list.map(({frames,lag,track,last},i)=>{
   const dir=i?-1:1,center=dir*(list.length===2?gap/2:rig.scale*84)
   const r=render(rig,g,frames[f],lag[f],([x,y])=>[center+dir*x,-y],i?[154,204,255,255]:[255,255,255,255],mesh)
   track.push(r.bones)
   if(r.metrics.reach>Math.max(.001,stats.reach))actions[action].worstReach={actor:i,frame:f,limb:r.metrics.limb}
   for(const k of ['reach','sole','grip'])record(k,r.metrics[k])
   for(let j=0;j<2;j++){
    const foot=r.metrics.feet[j]
    if(foot&&last[j])record('slip',distance(foot,last[j]))
    last[j]=foot
   }
   return r.bones
  })
  if(list.length===2){
   const event=actions[action].events.find(e=>e.frame===f)
   if(event){
    const [a,b]=event.dir>0?states:states.reverse()
    const d=distance(a.tip.xy,closest(a.tip.xy,b.guard.xy,b.tip.xy))
    event.gap=ms(d);record('contact',d)
   }
  }
 }
 return {animate,tracks,report,meta:{fps,actions,texture:'atlas.png',name:'Fighter',spacing:gap,view:rig.view}}
}
