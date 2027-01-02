'use strict'
let zapChoices=[],zapSaved=null
const zapKeys=['caixa','alerta','status','data']
const zapLabels={caixa:'Nome da caixa',alerta:'Tipo de alerta',status:'Aberto ou encerrado',data:'Data e hora'}
const zapForm=()=> $('zapForm').elements
function zapMessage(msg){$('zapStatus').textContent=msg}
function zapVariableFields(count,selected=[]){
 const box=$('zapVariables');box.replaceChildren()
 for(let i=0;i<count;i++){
  const label=document.createElement('label');label.textContent='Variável {{'+(i+1)+'}}'
  const select=document.createElement('select');select.className='zapVar'
  for(const key of zapKeys)select.add(new Option(zapLabels[key],key))
  select.value=selected[i]||zapKeys[i%4];label.append(select);box.append(label)
 }
}
function zapCount(t){
 const body=(t?.components||[]).find(c=>String(c.type).toUpperCase()==='BODY')?.text||''
 return Math.max(0,...Array.from(body.matchAll(/\{\{(\d+)\}\}/g),m=>Number(m[1])))
}
function zapOptions(choices,selected){
 zapChoices=choices
 const el=zapForm().templateChoice;el.replaceChildren(new Option('Selecione um template',''))
 choices.forEach((t,i)=>el.add(new Option(t.name+' · '+t.language,String(i))))
 const i=choices.findIndex(t=>t.name===selected?.template&&t.language===selected?.language)
 el.value=i<0?'':String(i)
 zapVariableFields(i<0?0:zapCount(choices[i]),selected?.variables||[])
}
async function loadZap(){
 const current=tenant
 try{
  const cfg=await api('zapConfig',{})
  if(current!==tenant)return
  zapSaved=cfg;const f=zapForm()
  f.token.value='';f.destination.value=cfg.destination;f.enabled.checked=cfg.enabled
  $('zapTokenHint').textContent=cfg.hasToken?'Token salvo. Deixe em branco para manter.':'Use um token com mcp:connect, templates:read e messages:send.'
  zapOptions(cfg.template?[{name:cfg.template,language:cfg.language}]:[],cfg)
  zapVariableFields(cfg.variables.length,cfg.variables)
  const table=document.createElement('table');table.className='table table-sm'
  const h=table.createTHead().insertRow()
  for(const title of ['Data','Alerta','Estado','Envio']){const th=document.createElement('th');th.textContent=title;h.append(th)}
  const body=table.createTBody()
  for(const d of cfg.deliveries){
   const row=body.insertRow()
   for(const value of [date(d.created),d.kind,d.event,d.status==='accepted'?'Aceito pela ZapAPI':d.status==='cancelled'?'Cancelado':d.error||'Pendente'])row.insertCell().textContent=value
  }
  $('zapDeliveries').replaceChildren(table)
  if(!cfg.deliveries.length)$('zapDeliveries').textContent='Nenhum envio registrado.'
  zapMessage('')
 }catch(e){zapMessage(e.message)}
}
$('zapFetch').onclick=async()=>{
 const b=$('zapFetch');b.disabled=true;zapMessage('Consultando ZapAPI…')
 try{
  const result=await api('zapTemplates',{token:zapForm().token.value})
  zapOptions(result.templates,zapSaved)
  zapMessage(result.templates.length?'Templates aprovados carregados.':'Nenhum template aprovado encontrado.')
 }catch(e){zapMessage(e.message)}finally{b.disabled=false}
}
$('zapDisable').onclick=async()=>{
 try{await api('zapDisable',{});await loadZap();zapMessage('Envios desativados.')}
 catch(e){zapMessage(e.message)}
}
zapForm().templateChoice.onchange=()=>{
 const value=zapForm().templateChoice.value
 zapVariableFields(value===''?0:zapCount(zapChoices[Number(value)]))
}
$('zapForm').onsubmit=async e=>{
 e.preventDefault()
 const f=zapForm(),t=f.templateChoice.value===''?null:zapChoices[Number(f.templateChoice.value)]
 if(!t)return zapMessage('Selecione um template.')
 const button=$('zapForm').querySelector('button[type=submit],button:not([type])');button.disabled=true
 try{
  await api('zapSave',{token:f.token.value,destination:f.destination.value,enabled:f.enabled.checked,
   template:t.name,language:t.language,variables:Array.from(document.querySelectorAll('.zapVar'),x=>x.value)})
  await loadZap();zapMessage('Configuração salva.')
 }catch(err){zapMessage(err.message)}finally{button.disabled=false}
}
