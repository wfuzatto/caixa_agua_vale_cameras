'use strict'
// A elipse é marcada na foto de referência, sem depender de anéis na parede.
function setupLevels(){
 const form=$('config').elements
 const draft=(state.s.geometry||[]).map(g=>g.slice())
 const pictures=[]
 function midpoint(){
  const a=Number(form.zero.value),b=Number(form.full.value)
  $('midLevel').textContent=a<b&&b<=Number(form.height.value)?'50% corresponde a '+fmt((a+b)/2,2)+' m':'Confira os limites da escala'
 }
 form.zero.oninput=form.full.oninput=form.height.oninput=midpoint
 midpoint()
 $('calcCapacity').onclick=()=>{
  const d=Number(form.diameter.value),h=Number(form.height.value)
  if(!(d>0&&h>0))return notify('Informe o diâmetro e a altura total.')
  form.capacity.value=Math.round(Math.PI*d*d*h*250)
  notify('Capacidade calculada. Salve a calibração para aplicar.')
 }
 for(const [index,side] of ['low','high'].entries()){
  const select=$(side+'Pic'),canvas=$(side+'Img'),ctx=canvas.getContext('2d')
  const previous=select.value
  select.replaceChildren(new Option('Escolher foto…',''),...state.refs.filter(r=>r.photo).map(r=>new Option(date(r.ts)+' · Foto '+r.id,r.id)))
  if(previous)select.value=previous
  let img=null,start=null,box=null
  function draw(){
   if(!img)return
   ctx.drawImage(img,0,0,canvas.width,canvas.height)
   const g=box||draft[index]
   if(!g)return
   ctx.beginPath()
   ctx.ellipse(g[0]*canvas.width,g[1]*canvas.height,g[2]*canvas.width/2,g[3]*canvas.width,0,0,2*Math.PI)
   ctx.strokeStyle='#38f5c0';ctx.lineWidth=3;ctx.stroke()
  }
  function load(){
   canvas.hidden=!select.value
   img=null;box=null
   if(!select.value)return
   const pic=new Image()
   pic.onload=()=>{
    img=pic;pictures[index]=pic;canvas.width=pic.naturalWidth;canvas.height=pic.naturalHeight;draw()
   }
   pic.src=photo(select.value)
  }
  select.onchange=()=>{draft[index]=null;pictures[index]=null;load()}
  function pos(e){
   const r=canvas.getBoundingClientRect()
   return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]
  }
  canvas.onpointerdown=e=>{if(!img)return;start=pos(e);canvas.setPointerCapture(e.pointerId)}
  canvas.onpointermove=e=>{
   if(!start)return
   const end=pos(e),w=Math.abs(end[0]-start[0]),h=Math.abs(end[1]-start[1])
   if(w<.01||h<.01)return
   box=[(end[0]+start[0])/2,(end[1]+start[1])/2,w,h*canvas.height/canvas.width/2].map(v=>+v.toFixed(6))
   draw()
  }
  canvas.onpointerup=()=>{if(start&&box)draft[index]=box.slice();start=null;box=null;draw()}
  canvas.onpointercancel=()=>{start=null;box=null;draw()}
  load()
 }
 $('applyPics').onclick=async()=>{
  const low=Number(form.zero.value),high=Number(form.full.value)
  if(!draft[0]||!draft[1]||!$('lowPic').value||!$('highPic').value)return notify('Selecione as fotos e marque as duas superfícies.')
  if(draft[1][2]<=draft[0][2]||!(low<high&&high<=Number(form.height.value)))return notify('Confira as elipses e as alturas dos extremos.')
  if(!pictures[0]||!pictures[1])return notify('Aguarde o carregamento das fotos.')
  const marked=[]
  for(let i=0;i<2;i++){
   const pic=pictures[i],c=document.createElement('canvas')
   c.width=480;c.height=Math.round(480*pic.naturalHeight/pic.naturalWidth)
   const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(pic,0,0,c.width,c.height)
   const rgba=ctx.getImageData(0,0,c.width,c.height).data,rgb=new Uint8Array(c.width*c.height*3)
   for(let a=0,b=0;a<rgba.length;a+=4){rgb[b++]=rgba[a];rgb[b++]=rgba[a+1];rgb[b++]=rgba[a+2]}
   const signature=await describeBoundary(rgb,c.width,c.height,draft[i])
   if(!signature)return notify('A elipse precisa estar mais visível dentro da foto.')
   marked.push([...draft[i],signature])
  }
  geometry=marked
  geometryRefs=['low','high'].map(side=>Number($(side+'Pic').value))
  form.points.value=geometry[0][2]+' '+low+'\n'+geometry[1][2]+' '+high
  notify('Elipses preparadas. Salve a calibração para ativar.')
 }
}
