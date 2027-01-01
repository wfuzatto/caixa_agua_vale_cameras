'use strict'
const cam=$('camForm'), controls=cam.elements
let sequence=0, ticket=null, cameraState=null, previewImage=null

function resetCamera(){
 sequence++;ticket=null;previewImage=null
 $('camSave').disabled=true;$('camRef').hidden=true
 $('camTest').disabled=false
 $('camView').textContent='Teste a conexão para ver a imagem'
 $('camMessage').textContent='Confira o enquadramento antes de salvar.'
 $('camMessage').className='mt-3'
 if(page!=='camera')controls.password.value=''
}
function cameraMessage(text,error=false){
 $('camMessage').textContent=text
 $('camMessage').className='mt-3 '+(error?'text-danger':'text-success')
}
async function cameraSetup(){
 resetCamera();cam.reset();cameraState=null
 $('camToggle').hidden=true;$('keepWrap').hidden=true
 $('camTest').disabled=true;$('bridge').textContent='Consultando…';$('camStatus').textContent=''
 const request=sequence
 try{
  const info=await api('camInfo',{})
  if(request!==sequence)return
  cameraState=info
  $('bridge').textContent=info.online?'● Coletor online':'● Coletor offline'
  $('bridge').className=info.online?'text-success':'text-danger'
  $('camStatus').textContent=state.name+' · '+(!info.camera?'Sem câmera cadastrada':info.enabled?'Captura ativa':'Captura pausada')
  if(info.camera)for(const [k,v] of Object.entries(info.camera))controls[k].value=v
  $('camToggle').hidden=!info.camera
  $('camToggle').textContent=info.enabled?'Pausar captura':'Retomar captura'
  $('keepWrap').hidden=!info.saved;$('keep').checked=info.saved
  controls.password.placeholder=info.saved?'Senha cadastrada':''
  $('camTest').disabled=false
  if(!info.online)cameraMessage('Inicie o coletor local para testar a conexão.',true)
 }catch(e){cameraMessage(e.message,true)}
}
cam.oninput=e=>{
 if(!cameraState)return
 resetCamera()
 if(e.target===$('keep')){
  if($('keep').checked)controls.password.value=''
 }else $('keep').checked=false
}
controls.protocol.onchange=()=>{
 const protocol=controls.protocol.value
 controls.port.value={http:80,https:443,rtsp:554}[protocol]
 controls.path.value=protocol==='rtsp'?'/Streaming/Channels/101':'/ISAPI/Streaming/channels/101/picture'
}
cam.onsubmit=async e=>{
 e.preventDefault()
 if(!cameraState)return
 resetCamera()
 const current=sequence
 $('camTest').disabled=true
 $('camView').textContent='Buscando imagem…'
 $('camMessage').textContent='Aguardando resposta do coletor local.'
 try{
  const test=await api('camTest',{...Object.fromEntries(new FormData(cam)),reuse:$('keep').checked})
  for(let i=0;i<35;i++){
   await new Promise(r=>setTimeout(r,950))
   if(current!==sequence)return
   const data=await api('camPreview',{ticket:test.ticket})
   if(current!==sequence)return
   if(!data.image)continue
   const img=new Image()
   img.src='data:image/jpeg;base64,'+data.image
   img.alt='Prévia da câmera';img.style='width:100%;height:320px;object-fit:contain'
   await img.decode()
   if(current!==sequence)return
   const canvas=document.createElement('canvas')
   canvas.width=480;canvas.height=Math.round(480*img.naturalHeight/img.naturalWidth)
   const ctx=canvas.getContext('2d',{willReadFrequently:true})
   ctx.drawImage(img,0,0,canvas.width,canvas.height)
   const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data
   const rgb=new Uint8Array(canvas.width*canvas.height*3)
   for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}
   const vision=inspectTank(rgb,canvas.width,canvas.height,state.s.regions)
   $('camView').innerHTML=frame({photo:1,src:img.src,vision})
   $('camView').querySelector('.frame').style.height='100%'
   $('bridge').textContent='● Coletor online';$('bridge').className='text-success'
   cameraMessage('Conexão confirmada às '+new Date().toLocaleTimeString('pt-BR')+'. Salve em até 3 minutos para iniciar a captura.')
   previewImage=data.image;ticket=test.ticket
   $('camSave').disabled=false;$('camRef').hidden=false
   return
  }
  throw Error('Tempo esgotado. Verifique se o coletor está ligado.')
 }catch(e){
  if(current===sequence){$('camView').textContent='Sem imagem';cameraMessage(e.message,true)}
 }finally{if(current===sequence)$('camTest').disabled=false}
}
$('camSave').onclick=async()=>{
 if(!ticket)return
 $('camSave').disabled=true
 try{
  await api('camSave',{ticket})
  notify('Câmera salva e captura ativada')
  if(page==='camera')await cameraSetup()
 }catch(e){cameraMessage(e.message,true)}
}
$('camToggle').onclick=async()=>{
 if(!cameraState)return
 await api('camToggle',{rev:cameraState.rev});await cameraSetup()
}
$('camRef').onclick=async()=>{
 if(!previewImage)return
 const f=await (await fetch('data:image/jpeg;base64,'+previewImage)).blob()
 const dt=new DataTransfer()
 dt.items.add(new File([f],'camera.jpg',{type:'image/jpeg'}))
 clearPhoto();$('file').files=dt.files
 await $('file').onchange()
 if(!pending||!pending.vision.size)return notify('Não foi possível identificar a água nesta foto.')
 await api('save',{...pending,reference:true})
 clearPhoto();await refresh();$('camRef').hidden=true
 notify('Referência salva. Disponível em Calibração.')
}
function setupLevels(){
 const form=$('config').elements
 function midpoint(){
  const a=Number(form.zero.value),b=Number(form.full.value)
  $('midLevel').textContent=a<b&&b<=Number(form.height.value)?'50% corresponde a '+fmt((a+b)/2,2)+' m':'Confira os limites da escala'
 }
 form.zero.oninput=form.full.oninput=form.height.oninput=midpoint
 midpoint()
 for(const side of ['low','high']){
  const select=$(side+'Pic'),img=$(side+'Img')
  const options=state.refs.filter(r=>r.vision.size).map(r=>new Option(date(r.ts)+' · '+fmt(r.vision.size,5),r.id))
  select.replaceChildren(new Option('Escolher foto…',''),...options)
  img.hidden=true
  select.onchange=()=>{img.hidden=!select.value;if(select.value)img.src=photo(select.value)}
 }
 $('applyPics').onclick=()=>{
  const [a,b]=['low','high'].map(side=>state.refs.find(r=>String(r.id)===$(side+'Pic').value)?.vision.size)
  const low=Number(form.zero.value),high=Number(form.full.value)
  if(!(a>0&&b>a+.012502))return notify('Escolha a foto de menor nível primeiro e use imagens com níveis distintos.')
  if(!(low<high&&high<=Number(form.height.value)))return notify('Confira as alturas de 0% e 100%.')
  form.points.value=a+' '+low+'\n'+b+' '+high
  notify('Curva preparada. Clique em Salvar calibração para confirmar.')
 }
}
