'use strict'
const $=id=>document.getElementById(id)
let simulationPreview=null
let custom='',reviewId,state,tank=1,tenant=1,context,page='home',chart,mark=true,offset=0,timer,busy=0
const fmt=(x,d=0)=>x==null?'—':Number(x).toLocaleString('pt-BR',{maximumFractionDigits:d,minimumFractionDigits:d})
const date=t=>new Date(t*1000).toLocaleString('pt-BR')
const flow=j=>j===null?'Inconclusivo':j?'Jato visível':'Sem jato'
const inletSummary=v=>['A','B'].map((name,i)=>name+' · '+(v?.regions?.[i]?flow(v.jets?.[i]??null):'Não configurada')).join(' / ')
const photo=id=>'api.php?action=photo&id='+Number(id)
const icons=['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z','M3 3v18h18M6 16l5-6 4 3 6-8','M2 6h5l2-3h6l2 3h5v15H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0','M5 10a7 7 0 0 1 14 0v5l2 3H3l2-3zM10 21h4','M3 6h5m4 0h9M3 17h10m4 0h4M8 4h4v4H8zM13 15h4v4h-4z','M4 21v-4a8 6 0 0 1 16 0v4M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0']
icons.push('M2 6h13v12H2zM15 10l7-4v12l-7-4z','M3 21h18M5 21V7l7-4 7 4v14M9 10h2m3 0h2M9 14h2m3 0h2')
document.querySelectorAll('nav button').forEach((b,i)=>{
 b.insertAdjacentHTML('afterbegin',`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="${icons[i]}"/></svg>`)
 b.onclick=()=>go(b.dataset.page)
})
function notify(msg){
 $('toast').textContent=msg;$('toast').hidden=false
 clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,5000)
}
window.onunhandledrejection=e=>notify(e.reason.message)
async function api(action,data){
 const r=await fetch('api.php?action='+action+(data?'':'&tank='+tank+'&tenant='+tenant+'&hours='+$('hours').value+custom),
 data?{method:'POST',headers:{'Content-Type':'application/json','X-Monitor':'1'},body:JSON.stringify({...data,tank,tenant})}:{})
 const obj=await r.json()
 if(r.status===401){$('shell').hidden=true;$('signin').hidden=false;state=null;if(['state','context'].includes(action))return}
 if(!r.ok)throw Error(obj.error)
 return obj
}
function go(next){
 if(next==='master'&&!context?.platform)return
 page=next;offset=0
 for(const k of ['home','history','photos','alerts','settings','manage','camera','master','plot'])$(k).hidden=k==='plot'?!['home','history'].includes(next):k!==next
 for(const b of document.querySelectorAll('nav button')){
  b.classList.toggle('active',b.dataset.page===page)
  if(b.dataset.page===page)$('title').textContent=b.childNodes[1].textContent.trim()
 }
 if(page==='settings')configuration()
 if(page==='manage'&&context?.role==='admin')loadZap()
 if(page==='camera')cameraSetup();else resetCamera()
 render()
}
async function refresh(init=false){
 const token=++busy
 let data
 if(init){
  const ctx=await api('context',{})
  if(!ctx||token!==busy)return
  context=ctx;tenant=Number(ctx.tenant)
  if(!ctx.tanks.some(t=>Number(t.id)===Number(tank)))tank=Number(ctx.tanks[0]?.id||0)
  $('tenant').replaceChildren(...ctx.tenants.map(t=>new Option(t.name,t.id,false,Number(t.id)===tenant)))
  $('masterNav').hidden=!(ctx.platform&&ctx.role==='admin')
  $('platformPanel').hidden=!ctx.platform
  $('newTenant').hidden=!ctx.platform
  $('createTenant').textContent='Empresa · '+ctx.tenants.find(t=>Number(t.id)===tenant)?.name
  document.querySelectorAll('nav button').forEach(b=>b.disabled=!tank&&!['manage','master'].includes(b.dataset.page))
  if(!tank){
   state={login:ctx.login,role:ctx.role,tanks:[],name:'Sem caixas',empty:true}
   $('signin').hidden=true;$('shell').hidden=false
   go(ctx.platform?'master':ctx.role==='admin'?'manage':'home');return
  }
 }
 try{data=await api('state')}catch(e){
  $('notice').hidden=false;$('notice').textContent='Sem conexão • dados desatualizados';throw e
 }
 if(!data||token!==busy)return
 $('signin').hidden=true;$('shell').hidden=false;state=data
 for(const r of [...data.history,...data.refs,data.last,data.valid])if(r)r.vision=JSON.parse(r.vision)
 if(init)go('home');else render()
}
function frame(r,overlay=true){
 if(!r?.photo)return 'Sem imagem disponível'
 const v=r.vision
 const line=overlay&&v.size?`<i style="left:${100*(v.cx-v.size/2)}%;width:${100*v.size}%;top:${100*v.top}%;height:${100*(v.bottom-v.top)}%"></i>`:''
 const jets=overlay&&v.size?'<svg class="jetOverlay" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Áreas analisadas"></svg>':''
 const data=jets? ' data-vision="'+encodeURIComponent(JSON.stringify(v))+'"':''
 return `<div class="frame"${data}><img alt="Interior do reservatório" onload="paintJets(this)" src="${r.src||photo(r.id)}">${line}${jets}</div>`
}
function paintJets(img){
 const parent=img.closest('.frame'),svg=parent?.querySelector('.jetOverlay')
 if(!svg||!img.naturalWidth)return
 const v=JSON.parse(decodeURIComponent(parent.dataset.vision))
 const configured=!!v.regions?.length
 const boxes=configured?v.regions:[]
 const ratio=img.naturalWidth/img.naturalHeight
 const ns='http://www.w3.org/2000/svg'
 svg.replaceChildren()
 boxes.forEach(([l,t,r,b],i)=>{
  const clamp=n=>Math.max(0,Math.min(100,n))
  const x=clamp(100*(v.fixedRegions&&configured?l:v.cx+v.size*l)),y=clamp(100*(v.fixedRegions&&configured?t:v.cy+v.size*t*ratio))
  const right=clamp(100*(v.fixedRegions&&configured?r:v.cx+v.size*r)),bottom=clamp(100*(v.fixedRegions&&configured?b:v.cy+v.size*b*ratio))
  if(right<=x||bottom<=y)return
  const status=configured?v.jets[i]:v.flow
  const color=status===true?'#4dffae':status===false?'#ffd166':'#ffb454'
  const rect=document.createElementNS(ns,'rect')
  for(const [k,n] of Object.entries({x,y,width:right-x,height:bottom-y,stroke:color,fill:color,'fill-opacity':.13,'stroke-width':2,'vector-effect':'non-scaling-stroke','stroke-dasharray':status===null?'5 3':'none'}))rect.setAttribute(k,n)
  svg.append(rect)
 })
}
function inspect(r){
 if(!r)return
 $('comparison').innerHTML=frame(r)
 const q=r.vision.quality||{},percent=x=>x==null?'—':fmt(100*x)+'%'
 const rows=[
  ['Captura',date(r.ts),'Data e hora da foto.'],
  ['Nível da água',r.pct==null?'—':fmt(r.pct,1)+'%','Percentual entre as alturas calibradas de 0% e 100%.'],
  ['Coluna de água',r.height==null?'—':fmt(r.height,2)+' m','Altura estimada a partir do fundo.'],
  ['Volume',r.liters==null?'—':fmt(r.liters)+' L','Volume calculado com a calibração da caixa.'],
  ['Índice óptico',r.vision.size==null?'—':fmt(r.vision.size,5),'Largura da coroa detectada dividida pela largura da imagem. Não representa o percentual de água.'],
  ['Modo da imagem',q.mode||'—','Classificação da imagem.'],
  ['Geometria',percent(q.geometry),'Indicador de suporte geométrico do detector, sem garantia estatística de certeza.'],
  ['Textura',percent(q.texture),'Indicador de textura usado na detecção.'],
  ['Contraste',q.contrast==null?'—':fmt(q.contrast,1),'Variação de luminosidade da imagem.'],
  ['Foco',q.focus==null?'—':fmt(q.focus,1),'Indicador de nitidez calculado na imagem.'],
  ['Entradas',inletSummary(r.vision),'Estado visual de cada entrada configurada.'],
  ['Calibração','v'+r.version,r.vision.reviewed?'Leitura revisada.':'Versão usada na leitura.']
 ]
 if(r.reason)rows.unshift(['Observação',r.reason,'Motivo informado na análise.'])
 const table=document.createElement('table');table.className='table table-sm table-striped align-middle'
 const head=table.createTHead().insertRow()
 for(const name of ['Indicador','Valor','Significado']){
  const th=document.createElement('th');th.textContent=name;head.append(th)
 }
 const body=table.createTBody()
 for(const row of rows){const tr=body.insertRow();for(const value of row)tr.insertCell().textContent=value}
 $('summary').replaceChildren(table)
 reviewId=Number(r.id)
 $('deletePhoto').hidden=!r.photo||state.role==='operador'
 $('deleteStatus').textContent=''
 $('review').hidden=state.role==='operador'||r.version!==state.version
 $('review').reset()
 $('detail').showModal()
}
$('deletePhoto').onclick=async()=>{
 const linked=(state.s.geometryRefs||[]).includes(Number(reviewId))||(state.s.jetRefs||[]).some(r=>r.id==reviewId)
 const evidence=state.alerts.some(a=>a.evidence==reviewId)
 const warning=(linked?' A calibração vinculada será removida.':'')+(evidence?' A imagem será removida da evidência do alerta.':'')
 if(!confirm('Apagar esta foto? A medição e o histórico serão mantidos.'+warning))return
 $('deletePhoto').disabled=true
 try{
  await api('deletePhoto',{id:reviewId,detach:true})
  $('detail').close();await refresh();notify('Foto apagada')
 }catch(e){$('deleteStatus').textContent=e.message}
 finally{$('deletePhoto').disabled=false}
}

function render(){
 if(state.empty){
  $('account').textContent=state.login;$('crumb').textContent=state.name
  $('tank').replaceChildren(new Option('Sem caixas',''))
  $('notice').textContent='Esta empresa ainda não possui caixas.';$('notice').hidden=false
  document.querySelectorAll('.admin').forEach(e=>e.hidden=state.role!=='admin')
  return
 }
 $('clearPreview').hidden=!simulationPreview
 const {s,last,valid,refs,stale,trend,alerts,version,role,history}=state
 $('account').textContent=state.login
 $('upload').hidden=state.role==='operador'
 $('crumb').textContent=state.name
 $('version').textContent='Calibração v'+version
 $('tank').replaceChildren(...state.tanks.map(t=>new Option(t.name+(t.pct==null?'':' · '+fmt(t.pct,1)+'%'),t.id,false,t.id==tank)))
 document.querySelectorAll('.tech').forEach(e=>e.hidden=role==='operador')
 document.querySelectorAll('.admin').forEach(e=>e.hidden=role!=='admin')
 $('count').textContent=alerts.filter(a=>!a.ended).length||''
 const sample=!last&&refs.length
 const r=simulationPreview||last||refs.find(x=>x.pct!=null)||refs.find(x=>x.vision?.size)||refs[0],v=r?.vision
 const warnings=[]
 if(simulationPreview&&page==='home')warnings.push('Simulação temporária. O histórico e a câmera permanecem inalterados.')
 else if(sample&&page!=='camera')warnings.push('Prévia da referência calibrada. Aguardando captura operacional.')
 if(page!=='camera'&&!s.geometry?.length)warnings.push('Calibre as elipses de 0% e 100% para novas leituras.')
 if(page!=='camera'&&s.points.length===2)warnings.push('Estimativa provisória com dois pontos.')
 if(page!=='camera'&&last&&last.version!==version)warnings.push('Última captura da versão anterior.')
 if(page!=='camera'&&last&&last.reason)warnings.push(last.reason+(valid?' • Último nível válido '+fmt(valid.pct,1)+'% em '+date(valid.ts):''))
 $('notice').textContent=warnings.join(' ');$('notice').hidden=!warnings.length
 $('status').innerHTML='<span class="pill '+(sample||stale||!last||last.reason?'warn':'')+'">● '+(simulationPreview?'Simulação':sample?'Referência':!last?'Aguardando captura':stale?'Sem atualização':last.reason?'Leitura inválida':last.source==='manual'?'Captura manual':'Câmera online')+'</span>'
 $('clock').textContent=r?(simulationPreview?'Simulação • ':sample?'Referência • ':'Última captura • ')+date(r.ts):'Sem leituras'
 $('capacity').textContent=fmt(s.capacity)+' L'
 const cards=[
 ['Nível',fmt(r?.pct,1),'%','Limite baixo · '+fmt(s.low)+'%'],
 ['Volume total',fmt(r?.liters),'L','Capacidade · '+fmt(s.capacity)+' L'],
 ['Coluna de água',fmt(r?.height,2),'m','Altura total · '+fmt(s.height,2)+' m'],
 ['Tendência',stale?'—':trend.label,'',stale||trend.rate===null?'Janela de 15 min':fmt(trend.delta)+' L · '+fmt(trend.rate)+' L/h']]
 $('metrics').innerHTML=cards.map(([a,b,c,d])=>`<div class="panel">${a}<strong>${b} <em>${c}</em></strong><span>${d}</span></div>`).join('')
 const level=r?.pct??0
 $('water').style.height=level+'%';$('water').hidden=!level
 $('gaugeText').textContent=r?.pct==null?'—':fmt(r.pct)+'%'
 $('inlets').innerHTML=['Entrada A','Entrada B'].map((k,i)=>{
  const label=!v?.regions?.[i]?'Não configurada':flow(v.jets?.[i]??null)
  return '<div>'+k+'<b>'+label+'</b></div>'
 }).join('')
 $('preview').innerHTML=frame(r,mark);$('preview').onclick=()=>inspect(r)
 $('caption').textContent=!r?'Aguardando imagem':mark?'Imagem analisada • toque para ampliar':'Imagem original • toque para ampliar'
 if(['home','history'].includes(page))draw()
 if(page==='history')list()
 if(page==='photos'){
  $('gallery').replaceChildren(...refs.filter(r=>r.photo).map(r=>{
    let b=document.createElement('button')
    b.innerHTML=`<img src="${photo(r.id)}" alt="Referência">${fmt(r.pct,1)}% · Índice ${fmt(r.vision.size,5)}`
    b.onclick=()=>inspect(r);return b
  }))
 }
 if(page==='alerts'){
  const events=$('events')
  if(!alerts.length){events.textContent='Sem ocorrências';return}
  const table=document.createElement('table');table.className='table table-bordered table-striped align-middle'
  const header=table.createTHead().insertRow()
  for(const title of ['Alerta','Início','Encerramento','Estado','Evidência','Reconhecimento']){
   const th=document.createElement('th');th.textContent=title;header.append(th)
  }
  const body=table.createTBody()
  for(const a of alerts){
   const row=body.insertRow()
   for(const value of [a.kind,date(a.started),a.ended?date(a.ended):'—',a.ended?'Encerrado':'Aberto'])row.insertCell().textContent=value
   const evidence=row.insertCell()
   if(a.evidence){const link=document.createElement('a');link.href=photo(a.evidence);link.textContent='Foto';link.target='_blank';evidence.append(link)}else evidence.textContent='—'
   const cell=row.insertCell()
   if(a.ack)cell.textContent='Reconhecido por '+a.ack
   else{
    const button=document.createElement('button');button.className='link';button.textContent='Reconhecer'
    button.onclick=async()=>{button.disabled=true;try{await api('ack',{id:a.id});await refresh()}finally{button.disabled=false}}
    cell.append(button)
   }
  }
  events.className='table-responsive';events.replaceChildren(table)
 }
}
function draw(){
 let rows=state.history.slice().reverse(),unit=$('unit').value
 const end=state.until,start=state.since,span=end-start
 const max={pct:100,height:state.s.height,liters:state.s.capacity}[unit]
 const data=[],valid=[]
 let prev=null
 for(const r of rows){
  if(prev&&(r.ts-prev.ts>state.s.interval*1.6||r.version!==prev.version))data.push({x:r.ts-1,y:null})
  data.push({x:r.ts,y:r[unit],row:r});if(r[unit]!=null)valid.push(r[unit])
  prev=r
 }
 const label=t=>new Date(t*1000).toLocaleString('pt-BR',span>86500?{day:'2-digit',month:'short',hour:'2-digit'}:{hour:'2-digit',minute:'2-digit'})
 $('stats').textContent=valid.length?`Mín. ${fmt(Math.min(...valid),1)}  ·  Máx. ${fmt(Math.max(...valid),1)}  ·  ${valid.length} de ${rows.length} leituras válidas`:'Aguardando medições operacionais neste período'
 chart?.destroy()
 chart=new Chart($('chart'),{type:'line',data:{datasets:[{data,borderColor:'#087ad9',backgroundColor:'#119cec17',fill:true,pointRadius:rows.length<100?3:0,borderWidth:2},
 ...['low','high'].filter(()=>unit==='pct').map(key=>({data:[{x:start,y:state.s[key]},{x:end,y:state.s[key]}],borderColor:'#e3a042',borderWidth:1,borderDash:[5,6],pointRadius:0}))]},
 options:{animation:false,responsive:true,maintainAspectRatio:false,parsing:false,
 scales:{x:{type:'linear',min:start,max:end,grid:{display:false},ticks:{maxTicksLimit:innerWidth<550?3:7,callback:label}},y:{min:0,suggestedMax:max,ticks:{maxTicksLimit:6}}},
 interaction:{intersect:false,mode:'nearest',axis:'x'},onClick:(_,items)=>{const a=items.find(x=>!x.datasetIndex);if(a)inspect(data[a.index].row)},
 plugins:{legend:{display:false},tooltip:{filter:t=>!t.datasetIndex,callbacks:{title:items=>items.length?date(items[0].raw.x):''}}}}})
 $('flowbar').replaceChildren()
 if(!rows.length)return
 for(const [i,name] of ['Entrada A','Entrada B'].entries()){
  const div=document.createElement('div'),bar=document.createElement('span')
  let seconds=0
  const track=document.createElement('canvas');track.width=1300;track.height=9;track.style='width:100%;height:9px;display:block'
  const ctx=track.getContext('2d')
  rows.forEach((r,k)=>{
    const j=r.vision.jets?.[i]??null
    const dt=Math.min(state.s.interval,(rows[k+1]?.ts??end)-r.ts)
    if(j)seconds+=dt
    ctx.fillStyle=j===null?'#d3dde4':j?'#10af9c':'#637a91'
    ctx.fillRect((r.ts-start)*1300/span,0,Math.max(1,dt*1300/span),9)
  })
  bar.append(track);div.append(name,bar,fmt(seconds/60,1)+' min');$('flowbar').append(div)
 }
 $('flowbar').append('Verde • jato visível   /   Cinza escuro • sem jato   /   Cinza claro • inconclusivo')
}
function list(){
 const rows=state.history.slice(offset,offset+25)
 const days={}
 for(const r of state.history){
   const k=new Date(r.ts*1000).toLocaleDateString('pt-BR')
   const d=days[k]??={n:0,valid:0,min:100,max:0}
   d.n++
   if(r.pct!=null){d.min=Math.min(d.min,r.pct);d.max=Math.max(d.max,r.pct);d.valid++}
 }
 $('days').innerHTML=Object.entries(days).map(([k,d])=>'<p>'+k+' · '+d.valid+'/'+d.n+' válidas · '+(d.valid?fmt(d.min,1)+'% a '+fmt(d.max,1)+'%':'Sem leitura')+'</p>').join('')
 if(state.history.length===45000)$('days').prepend('Limite de 45.000 registros. Reduza o período.')

 $('csv').href='api.php?action=csv&tank='+tank
 $('log').innerHTML='<div class="table-responsive"><table class="table"><thead><tr><th>Captura</th><th>Nível</th><th>Litros</th><th>Altura</th><th>Entrada A</th><th>Entrada B</th><th>Origem</th><th>Imagem</th></tr></thead><tbody>'+rows.map((r,i)=>`<tr><td>${date(r.ts)}</td><td>${fmt(r.pct,1)}%</td><td>${fmt(r.liters)}</td><td>${fmt(r.height,2)} m</td><td>${r.vision.regions?.[0]?flow(r.vision.jets[0]):'Não configurada'}</td><td>${r.vision.regions?.[1]?flow(r.vision.jets[1]):'Não configurada'}</td><td>${r.source} · v${r.version}</td><td><button class="link" data-index="${i}">Detalhes</button></td></tr>`).join('')+'</tbody></table></div>'
 $('log').querySelectorAll('button').forEach(b=>b.onclick=()=>inspect(rows[b.dataset.index]))
 $('page').textContent=state.history.length+' registros';$('prev').disabled=!offset;$('next').disabled=offset+25>=state.history.length
}
$('prev').onclick=()=>{offset-=25;list()};$('next').onclick=()=>{offset+=25;list()}
$('hours').onchange=()=>{offset=0;custom='';$('range').hidden=$('hours').value!=='custom';if($('range').hidden)refresh()};$('unit').onchange=draw
$('clearPreview').onclick=()=>{simulationPreview=null;render()}
$('tank').onchange=()=>{simulationPreview=null;resetCamera();tank=Number($('tank').value);clearPhoto();refresh(true)}
$('tenant').onchange=async()=>{resetCamera();$('tokenValue').value='';$('tenantToken').hidden=true;tenant=Number($('tenant').value);tank=0;clearPhoto();await refresh(true);go('manage')}
$('overlay').onclick=()=>{mark=!mark;$('overlay').textContent=mark?'Ver original':'Ver análise';render()}
$('upload').onclick=()=>$('file').click()
$('logout').onclick=async()=>{await api('logout',{});location.reload()}
for(const k of ['login','user'])$(k).onsubmit=async e=>{
 e.preventDefault()
 const result=await api(k,Object.fromEntries(new FormData($(k))))
 $(k).reset()
 if(k==='user')notify('Usuário criado');else refresh(true)
}
$('create').onsubmit=async e=>{
 e.preventDefault()
 const d=Object.fromEntries(new FormData($('create')))
 const camera={ip:d.camIp,port:d.camPort,protocol:d.camProtocol,path:d.camPath,user:d.camUser,password:d.camPassword}
 const result=await api('create',{name:d.name,height:d.height,diameter:d.diameter,capacity:d.capacity,camera})
 $('create').reset();tank=Number(result.id);clearPhoto()
 await refresh(true);go('camera');notify('Caixa e câmera cadastradas. Teste a conexão para ativar a captura.')
}
$('newTenant').onsubmit=async e=>{
 e.preventDefault()
 if(!context?.platform)return
 const result=await api('tenant',Object.fromEntries(new FormData($('newTenant'))))
 $('newTenant').reset();tenant=Number(result.id);tank=0
 await refresh(true);go('master')
 $('tokenValue').value=result.token;$('tenantToken').hidden=false
}
$('hideToken').onclick=()=>{$('tokenValue').value='';$('tenantToken').hidden=true}
$('range').onsubmit=e=>{
 e.preventDefault()
 const d=new FormData($('range')),a=new Date(d.get('from')+'T00:00:00')/1000,b=new Date(d.get('to')+'T23:59:59')/1000
 if(a>b||a>state.now||b-a>31*86400)return notify('Escolha até 31 dias com início no passado')
 custom='&since='+a+'&until='+b;offset=0;refresh()
}
$('review').onsubmit=async e=>{
 e.preventDefault()
 await api('review',{id:reviewId,...Object.fromEntries(new FormData($('review')))})
 $('detail').close();await refresh();notify('Revisão registrada')
}
refresh(true)
setInterval(()=>{if(state&&!document.hidden&&['home','alerts'].includes(page)&&!$('detail').open&&$('hours').value!=='custom')refresh()},15000)
