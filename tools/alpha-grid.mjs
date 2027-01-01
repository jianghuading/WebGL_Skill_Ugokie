// Keep geometry on the silhouette and two pixels beyond it for texture filtering.
export function prune(grid,rgba,w,h){
 const {index,uv,tri}=grid
 const kept=[],used=new Map(),coords=[]
 for(let k=0;k<tri.length;k+=3){
  const ids=tri.slice(k,k+3),xy=ids.map(v=>uv[v])
  const xs=xy.map(v=>v[0]),ys=xy.map(v=>v[1])
  const l=Math.max(0,Math.floor(Math.min(...xs))-2),r=Math.min(w-1,Math.ceil(Math.max(...xs))+2)
  const top=Math.max(0,Math.floor(Math.min(...ys))-2),b=Math.min(h-1,Math.ceil(Math.max(...ys))+2)
  let visible=false
  for(let y=top;y<=b&&!visible;y++)for(let x=l;x<=r;x++)if(rgba[4*(w*y+x)+3]>9){visible=true;break}
  if(!visible)continue
  for(const id of ids){
   if(!used.has(id))used.set(id,coords.push(uv[id])-1)
   kept.push(used.get(id))
  }
 }
 if(!coords.length)throw Error('missing layer '+index)
 return {index,uv:coords,tri:kept}
}
