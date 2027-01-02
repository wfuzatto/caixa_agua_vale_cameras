'use strict'
let jetDraft=[]
function setupJetGallery(){
 jetDraft=(state.s.jetRefs||[]).slice()
 $('jetGallery').replaceChildren()
 showJetRefs()
 $('clearJet').onclick=()=>{jetDraft=[];showJetRefs()}
}
function showJetRefs(){
 const off=jetDraft[0],on=jetDraft[1]
 $('jetStatus').textContent='Desligado: '+(off?'Foto '+off.id:'não selecionado')+' · Ligado: '+(on?'Foto '+on.id:'não selecionado')+' · Salve a calibração para aplicar.'
 for(const b of $('jetGallery').querySelectorAll('button')){
  const chosen=jetDraft[Number(b.dataset.side)]?.id===Number(b.dataset.id)
  b.classList.toggle('chosen',chosen)
  b.classList.toggle('btn-primary',chosen)
  b.classList.toggle('btn-outline-primary',!chosen)
  b.setAttribute('aria-pressed',String(chosen))
  b.textContent=chosen?'Selecionado':Number(b.dataset.side)===0?'Usar como desligado':'Usar como ligado'
 }
}
function addJetPhoto(p){
 const card=document.createElement('article'),img=document.createElement('img'),label=document.createElement('small')
 img.src=photo(p.id);img.loading='lazy';img.alt='Foto '+p.id;card.append(img)
 label.textContent='Foto '+p.id+' · '+date(p.ts);card.append(label)
 for(const [i,title] of ['Usar como desligado','Usar como ligado'].entries()){
  const b=document.createElement('button');b.type='button';b.className='btn btn-sm btn-outline-primary'
  b.dataset.side=i;b.dataset.id=p.id;b.textContent=title
  b.onclick=async()=>{
   const current=tank
   if(jetDraft[1-i]?.id===Number(p.id))return notify('Escolha duas fotos diferentes.')
   const pic=new Image();pic.src=photo(p.id)
   try{
    await pic.decode()
    if(current!==tank)return
    const c=document.createElement('canvas');c.width=480;c.height=Math.round(480*pic.height/pic.width)
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(pic,0,0,c.width,c.height)
    const rgba=ctx.getImageData(0,0,c.width,c.height).data,rgb=new Uint8Array(c.width*c.height*3)
    for(let a=0,k=0;a<rgba.length;a+=4){rgb[k++]=rgba[a];rgb[k++]=rgba[a+1];rgb[k++]=rgba[a+2]}
    jetDraft[i]={id:Number(p.id),signature:jetSignature(rgb,c.width,c.height)}
    showJetRefs()
   }catch(e){notify('Não foi possível carregar a referência.')}
  }
  card.append(b)
 }
 $('jetGallery').append(card)
 showJetRefs()
}
// A elipse é marcada na foto de referência, sem depender de anéis na parede.
function setupLevels(){
 const form=$('config').elements
 const draft=(state.s.geometry||[]).map(g=>g.slice())
 const pictures=[]
 const selectedTank=tank
 const gallery=$('calPhotoGallery')
 gallery.replaceChildren()
 setupJetGallery()
 function markGallery(){
  for(const button of gallery.querySelectorAll('button')){
   const active=$(button.dataset.side+'Pic').value===button.dataset.id
   button.setAttribute('aria-pressed',String(active))
   button.classList.toggle('chosen',active)
  }
 }
 function addPhoto(p){
  const card=document.createElement('article'),img=document.createElement('img')
  img.src=photo(p.id);img.loading='lazy';img.alt='Foto '+p.id
  card.append(img)
  const label=document.createElement('small')
  label.textContent='Foto '+p.id+' · '+date(p.ts);card.append(label)
  for(const [side,title] of [['low','Usar como 0%'],['high','Usar como 100%']]){
   const button=document.createElement('button')
   button.type='button';button.className='btn btn-sm btn-outline-primary'
   button.dataset.side=side;button.dataset.id=String(p.id);button.textContent=title
   button.onclick=()=>{
    const select=$(side+'Pic');select.value=p.id;select.dispatchEvent(new Event('change'));markGallery()
   }
   card.append(button)
  }
  gallery.append(card)
 }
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
  select.value=''
  const stored=state.s.geometryRefs?.[index]
  if(stored)select.value=stored
  else if(previous)select.value=previous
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
   const status=$(side+'Status')
   status.textContent=select.value?'Analisando a superfície…':''
   img=null;box=null
   if(!select.value)return
   const pic=new Image()
   pic.onload=async()=>{
    if(pic.src!==new URL(photo(select.value),location.href).href)return
    img=pic;pictures[index]=pic;canvas.width=pic.naturalWidth;canvas.height=pic.naturalHeight;draw()
    if(!draft[index]){
     const c=document.createElement('canvas');c.width=480;c.height=Math.round(480*pic.height/pic.width)
     const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(pic,0,0,c.width,c.height)
     const rgba=ctx.getImageData(0,0,c.width,c.height).data,rgb=new Uint8Array(c.width*c.height*3)
     for(let a=0,b=0;a<rgba.length;a+=4){rgb[b++]=rgba[a];rgb[b++]=rgba[a+1];rgb[b++]=rgba[a+2]}
     const v=await inspectTank(rgb,c.width,c.height)
     if(img!==pic||draft[index]||start||box)return
     if(!v.size){
      status.textContent='Contorno automático inconclusivo. Arraste um retângulo envolvendo a água para marcar a referência.'
      return
     }
     draft[index]=[v.cx,v.cy,v.size,(v.bottom-v.top)*c.height/c.width/2]
     status.textContent='Contorno sugerido. Confira e ajuste se necessário.'
     draw()
    }else status.textContent='Contorno salvo. Confira a marcação.'
   }
   pic.src=photo(select.value)
  }
  select.onchange=()=>{draft[index]=null;pictures[index]=null;load();markGallery()}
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
  canvas.onpointerup=()=>{if(start&&box){draft[index]=box.slice();$(side+'Status').textContent='Contorno marcado manualmente.'}start=null;box=null;draw()}
  canvas.onpointercancel=()=>{start=null;box=null;draw()}
  load()
 }
 // Inclui também capturas operacionais que ainda possuem foto armazenada.
 ;(async()=>{
  let after=0
  while(tank===selectedTank){
   const {ids,photos}=await api('reanalysisList',{after})
   if(tank!==selectedTank||!ids.length)return
   photos.forEach(p=>{addPhoto(p);addJetPhoto(p)})
   markGallery()
   for(const side of ['low','high']){
    const select=$(side+'Pic')
    const stored=state.s.geometryRefs?.[side==='low'?0:1]
    if(stored&&!select.value&&ids.some(id=>Number(id)===Number(stored))){
     select.value=stored;select.dispatchEvent(new Event('change'))
     const index=side==='low'?0:1
     draft[index]=(state.s.geometry?.[index]||[]).slice()
    }
   }
   after=ids.at(-1)
  }
 })().catch(e=>notify(e.message))
 $('applyPics').onclick=async()=>{
  const low=Number(form.zero.value),high=Number(form.full.value)
  if(!draft[0]||!draft[1]||!$('lowPic').value||!$('highPic').value||$('lowPic').value===$('highPic').value)return notify('Selecione duas fotos diferentes e confira as superfícies.')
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
   marked.push([...draft[i].slice(0,4),signature])
  }
  geometry=marked
  geometryRefs=['low','high'].map(side=>Number($(side+'Pic').value))
  form.points.value=geometry[0][2]+' '+low+'\n'+geometry[1][2]+' '+high
  notify('Elipses preparadas. Salve a calibração para ativar.')
 }
}
