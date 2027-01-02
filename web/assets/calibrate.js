'use strict'
let regionSpace=true,pending,regions=[],geometry=[],geometryRefs=[],selected,img,startPoint
function clearPhoto(){
 pending=null;$('analysis').hidden=true;$('file').value='';$('ref').checked=true
}
$('file').onchange=async()=>{
 const f=$('file').files[0]
 pending=null;$('analysis').hidden=true
 if(!f)return
 if(f.size>18000000)throw Error('Arquivo acima de 18 MB')
 const input=await createImageBitmap(f)
 const ratio=input.height/input.width
 if(ratio<.4||ratio>3)throw Error('Proporção inválida')
 const canvas=document.createElement('canvas')
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 function scale(w){
  canvas.width=w;canvas.height=Math.round(w*ratio);ctx.imageSmoothingQuality='high'
  ctx.drawImage(input,0,0,w,canvas.height)
 }
 scale(480)
 const rgba=ctx.getImageData(0,0,480,canvas.height).data
 const rgb=new Uint8Array(480*canvas.height*3)
 for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}
 const vision=await inspectTank(rgb,480,canvas.height,state.s.regions,state.s.geometry||[],state.s.jetRefs||[],state.s.fixedRegions||false)
 scale(Math.min(960,input.width))
 const src=canvas.toDataURL('image/jpeg',.82)
 input.close()
 if($('file').files[0]!==f)return
 $('candidate').innerHTML=frame({photo:1,src,vision})
 $('result').textContent=(vision.reason||'Índice óptico '+fmt(vision.size,5))+' · '+(vision.quality?.mode||'')+' · '+inletSummary(vision)
 pending={uid:Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''),vision,image:src.split(',')[1]}
 $('analysis').hidden=false
}
$('save').onclick=async()=>{
 if(!pending)return
 $('save').disabled=true
 try{
  const ref=$('ref').checked
  const saved=await api('save',{...pending,reference:ref})
  clearPhoto();await refresh();if(!ref)go('home')
  notify(saved.reason||'Salvo · '+fmt(saved.pct,1)+'%')
 }finally{$('save').disabled=false}
}
const fields={height:'Altura total (m)',capacity:'Capacidade (L)',diameter:'Diâmetro interno (m) · 0 se desconhecido',critical:'Crítico (%)',low:'Baixo (%)',high:'Alto (%)',interval:'Intervalo (10 a 300 s)',tolerance:'Margem estável (p.p.)',retention:'Retenção de fotos (dias)'}
$('reanalyze').onclick=async()=>{
 if(!confirm('Reanalisar todas as fotos salvas desta caixa com a calibração atual?'))return
 const button=$('reanalyze'),status=$('reanalysisStatus'),currentTank=tank
 button.disabled=true
 let after=0,done=0,skipped=0,failed=0
 try{
  while(tank===currentTank){
   const {ids,version}=await api('reanalysisList',{after})
   if(version!==state.version)throw Error('Calibração alterada. Reabra o painel.')
   if(!ids.length)break
   for(const id of ids){
    if(tank!==currentTank)throw Error('Caixa alterada.')
    after=id
    try{
     const response=await fetch(photo(id))
     if(!response.ok)throw Error('Foto indisponível')
     const img=await createImageBitmap(await response.blob())
     const c=document.createElement('canvas');c.width=480;c.height=Math.round(480*img.height/img.width)
     const ctx=c.getContext('2d',{willReadFrequently:true})
     ctx.drawImage(img,0,0,c.width,c.height);img.close()
     const rgba=ctx.getImageData(0,0,c.width,c.height).data,rgb=new Uint8Array(c.width*c.height*3)
     for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}
     const vision=await inspectTank(rgb,c.width,c.height,state.s.regions,state.s.geometry||[],state.s.jetRefs||[],state.s.fixedRegions||false)
     const result=await api('reanalyze',{id,version,vision})
     if(result.skipped)skipped++;else done++
    }catch(e){failed++}
    status.textContent='Reanalisadas '+done+' · preservadas '+skipped+' · falhas '+failed
   }
  }
  await refresh()
  notify('Reanálise concluída · '+done+' atualizadas · '+skipped+' preservadas · '+failed+' falhas')
 }catch(e){status.textContent=e.message}
 finally{button.disabled=false}
}
$('inputs').innerHTML=Object.entries(fields).map(([key,title])=>`<label>${title}<input type="number" min="0" step="any" name="${key}" required></label>`).join('')
function configuration(){
 const form=$('config').elements
 for(const [k,v] of Object.entries(state.s))if(!['regions','geometry','geometryRefs','jetRefs','fixedRegions'].includes(k))form[k].value=Array.isArray(v)?v.map(r=>r.join(' ')).join('\n'):v
 form.zero.value=state.s.zero??0
 form.full.value=state.s.full??state.s.height
 setupLevels()
 geometry=(state.s.geometry||[]).map(g=>g.slice())
 geometryRefs=(state.s.geometryRefs||[]).slice()
 regions=state.s.regions.map(row=>row.slice())
 regionSpace=!!state.s.fixedRegions||!regions.length
 $('pick').replaceChildren(...state.refs.filter(r=>r.photo&&(r.vision.size||geometryRefs.includes(Number(r.id)))).map(r=>new Option('Foto '+r.id,r.id)))
 loadReference()
}
function loadReference(){
 selected=state.refs.find(r=>r.id==$('pick').value)
 const index=geometryRefs.indexOf(Number(selected?.id)),g=geometry[index]
 if(selected&&g)selected={...selected,vision:{...selected.vision,cx:g[0],cy:g[1],size:g[2]}}
 $('zones').hidden=!selected
 if(!selected){$('zoneStatus').textContent='Adicione uma referência para marcar as entradas.';return}
 img=new Image();img.onload=()=>{
  if(!regionSpace&&selected?.vision?.size){
   const v=selected.vision,ratio=img.naturalWidth/img.naturalHeight
   regions=regions.map(([l,t,r,b])=>[v.cx+v.size*l,v.cy+v.size*t*ratio,v.cx+v.size*r,v.cy+v.size*b*ratio].map(q=>Math.max(0,Math.min(1,q))))
   regionSpace=true
  }
  paint()
 };img.src=photo(selected.id)
}
$('pick').onchange=loadReference
$('clearRegions').onclick=()=>{regions=[];regionSpace=true;paint()}
function paint(){
 if(!selected||!img.naturalWidth)return
 const c=$('zones'),ctx=c.getContext('2d'),v=selected.vision
 c.width=img.naturalWidth;c.height=img.naturalHeight
 ctx.drawImage(img,0,0)
 const d=v.size*c.width
 if(!regions.length&&v.quality?.jetBox){
  ctx.strokeStyle='#ffbe4a';ctx.lineWidth=3;ctx.setLineDash([8,5])
  const [left,top,right,bottom]=v.quality.jetBox
  ctx.strokeRect(v.cx*c.width+left*d,v.cy*c.height+top*d,(right-left)*d,(bottom-top)*d)
  ctx.setLineDash([])
 }
 regions.forEach(([x,y,r,b],i)=>{
  ctx.strokeStyle=ctx.fillStyle=i?'#ffbe4a':'#27ffeb';ctx.lineWidth=4;ctx.font='bold 28px Arial'
  ctx.strokeRect(x*c.width,y*c.height,(r-x)*c.width,(b-y)*c.height)
  ctx.fillText(i?'B':'A',x*c.width,y*c.height-5)
 })
 $('zoneStatus').textContent=regions.length+' de 2 entradas delimitadas'
}
function position(e){
 const box=$('zones').getBoundingClientRect(),v=selected.vision
 return [(e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height].map(x=>+Math.max(0,Math.min(1,x)).toFixed(4))
}
$('zones').onpointerdown=e=>{startPoint=position(e);$('zones').setPointerCapture(e.pointerId)}
$('zones').onpointermove=e=>{
 if(!startPoint)return
 const [x,y]=startPoint,[r,b]=position(e),i=Number($('which').value)
 if(i>regions.length||x===r||y===b)return
 regions[i]=[Math.min(x,r),Math.min(y,b),Math.max(x,r),Math.max(y,b)];paint()
}
$('zones').onpointerup=$('zones').onpointercancel=()=>{startPoint=null}
$('config').onsubmit=async e=>{
 e.preventDefault()
 if(!regionSpace)return notify('Abra uma foto de referência para converter as áreas antigas ou limpe as áreas.')
 if(jetDraft.length&&(!jetDraft[0]||!jetDraft[1]))return notify('Selecione as duas fotos de jato ou limpe as referências.')
 const data=new FormData($('config')),settings={regions,geometry,geometryRefs,jetRefs:jetDraft,fixedRegions:true}
 for(const [k,v] of data)settings[k]=(k in fields||k==='zero'||k==='full')?Number(v):v.trim()?v.trim().split(/\n+/).map(r=>r.trim().split(/\s+/).map(Number)):[]
 if(settings.diameter>0&&!settings.table.length){
  const physical=Math.PI*settings.diameter**2/4*settings.height*1000
  if(Math.abs(physical-settings.capacity)>settings.capacity*.05&&!confirm('O cilindro teria '+fmt(physical)+' L. Manter a capacidade informada como referência?'))return
 }
 await api('config',{settings,version:state.version});clearPhoto();await refresh(true);notify('Calibração salva')
}
