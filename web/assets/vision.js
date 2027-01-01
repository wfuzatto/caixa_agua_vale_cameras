// OpenCV usa a geometria da superfície em tons de cinza.
const visionReady=new Promise((resolve,reject)=>{
 const source=typeof module!=='undefined'?require('./opencv.js'):globalThis.cv
 if(!source)return reject(Error('OpenCV indisponível'))
 if(source.Mat)return resolve({cv:source})
 if(typeof source.then==='function')source.then(cv=>resolve({cv}),reject)
 else source.onRuntimeInitialized=()=>resolve({cv:source})
})
const medianVision=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
function boundaryFeatures(at,w,h,cx,cy,rx,ry){
 let edge=0,inside=0,outside=0,count=0,support=0
 const texture=(x,y)=>Math.abs(at(x+2,y)-at(x-2,y))+Math.abs(at(x,y+2)-at(x,y-2))
 for(let j=0;j<80;j++){
  const a=2*Math.PI*j/80,dx=rx*Math.cos(a),dy=ry*Math.sin(a),x=cx+dx,y=cy+dy
  if(x<5||x>w-5||y<5||y>h-5)continue
  const diff=Math.abs(at(cx+dx*.97,cy+dy*.97)-at(cx+dx*1.03,cy+dy*1.03))
  edge+=diff;support+=diff>8?1:0
  inside+=texture(cx+dx*.88,cy+dy*.88)
  outside+=texture(cx+dx*1.12,cy+dy*1.12)
  count++
 }
 if(count<40)return null
 return [edge/count/255,inside/count/255,outside/count/255,support/count]
}
async function describeBoundary(rgb,w,h,g){
 const {cv}=await visionReady
 const src=cv.matFromArray(h,w,cv.CV_8UC3,rgb),gray=new cv.Mat(),enhanced=new cv.Mat(),blur=new cv.Mat()
 const clahe=new cv.CLAHE(2,new cv.Size(8,8))
 try{
  cv.cvtColor(src,gray,cv.COLOR_RGB2GRAY);clahe.apply(gray,enhanced)
  cv.GaussianBlur(enhanced,blur,new cv.Size(5,5),1.1)
  const raw=blur.data,at=(x,y)=>raw[Math.max(0,Math.min(h-1,Math.round(y)))*w+Math.max(0,Math.min(w-1,Math.round(x)))]
  const f=boundaryFeatures(at,w,h,g[0]*w,g[1]*h,g[2]*w/2,g[3]*w)
  return f?f.map(v=>+v.toFixed(5)):null
 }finally{clahe.delete();blur.delete();enhanced.delete();gray.delete();src.delete()}
}
async function inspectTank(rgb,w,h,regions=[],geometry=[]){
 const {cv}=await visionReady
 const n=w*h,gray=new Uint8Array(n)
 let chroma=0,sum=0,sq=0,clipped=0
 for(let p=0;p<n;p++){
  const r=rgb[3*p],g=rgb[3*p+1],b=rgb[3*p+2]
  const v=Math.round(.299*r+.587*g+.114*b)
  gray[p]=v;sum+=v;sq+=v*v
  chroma+=Math.max(r,g,b)-Math.min(r,g,b)
  if(v<4||v>251)clipped++
 }
 const mean=sum/n,sd=Math.sqrt(Math.max(0,sq/n-mean*mean))
 const mode=chroma/n>12?'diurno':'monocromático'
 const quality={mode,brightness:+mean.toFixed(1),contrast:+sd.toFixed(1),clipped:+(clipped/n).toFixed(3),geometry:0,texture:0}
 let focus=0
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const p=y*w+x,l=4*gray[p]-gray[p-1]-gray[p+1]-gray[p-w]-gray[p+w]
  focus+=l*l
 }
 quality.focus=+(focus/n).toFixed(1)
 const invalid=reason=>{quality.visibility='insuficiente';return {size:null,reason,quality,flow:null,jets:[null,null],regions}}
 if(sd<3||clipped/n>.985){quality.imageMode=mode;quality.mode='visibilidade insuficiente';return invalid('Visibilidade insuficiente · contraste global')}
 quality.visibility='analisável'
 let mats=[]
 const keep=m=>(mats.push(m),m)
 try{
  const src=keep(cv.matFromArray(h,w,cv.CV_8UC1,gray))
  const enhanced=keep(new cv.Mat()),blur=keep(new cv.Mat()),edges=keep(new cv.Mat())
  const clahe=new cv.CLAHE(2.0,new cv.Size(8,8))
  try{clahe.apply(src,enhanced)}finally{clahe.delete()}
  cv.GaussianBlur(enhanced,blur,new cv.Size(5,5),1.1)
  cv.Canny(blur,edges,35,90)
  const raw=blur.data
  const at=(x,y)=>raw[Math.max(0,Math.min(h-1,Math.round(y)))*w+Math.max(0,Math.min(w-1,Math.round(x)))]
  const candidates=[]
  const finish=(cx,cy,rx,ry,quality)=>({size:+(2*rx/w).toFixed(5),cx:cx/w,cy:cy/h,
    top:Math.max(0,(cy-ry)/h),bottom:Math.min(1,(cy+ry)/h),quality,flow:null,jets:[null,null],regions,reason:null,algorithm:2})
  // Cada referência descreve a elipse da água na imagem. Coordenadas em unidades de largura.
  if(geometry.length===2){
   const [lo,hi]=geometry,low=lo[2]/2,high=hi[2]/2
   if(!(low>0&&high>low))return invalid('Referências geométricas inválidas')
   const scored=[]
   const edgeMap=edges.data
   for(let k=0;k<=160;k++){
    const radius=low+(high-low)*k/160
    const t=(1/radius-1/low)/(1/high-1/low)
    const u=(radius-low)/(high-low)
    const cx=w*(lo[0]+u*(hi[0]-lo[0]))
    const cy=h*(lo[1]+u*(hi[1]-lo[1]))
    const ry=w*(lo[3]+u*(hi[3]-lo[3]))
    let edge=0,inside=0,outside=0,count=0,support=0,canny=0
    const texture=(x,y)=>Math.abs(at(x+2,y)-at(x-2,y))+Math.abs(at(x,y+2)-at(x,y-2))
    for(let j=0;j<80;j++){
     const a=2*Math.PI*j/80,dx=radius*w*Math.cos(a),dy=ry*Math.sin(a)
     const x=cx+dx,y=cy+dy
     if(x<5||x>w-5||y<5||y>h-5)continue
     const diff=Math.abs(at(cx+dx*.97,cy+dy*.97)-at(cx+dx*1.03,cy+dy*1.03))
     const px=Math.round(x),py=Math.round(y)
     let hit=false
     for(let oy=-2;oy<=2;oy++)for(let ox=-2;ox<=2;ox++)if(edgeMap[(py+oy)*w+px+ox])hit=true
     canny+=hit?1:0
     edge+=diff;support+=diff>8?1:0
     inside+=texture(cx+dx*.88,cy+dy*.88)
     outside+=texture(cx+dx*1.12,cy+dy*1.12)
     count++
    }
    if(count<52)continue
    edge/=count;inside/=count;outside/=count
    const f=[edge/255,inside/255,outside/255,support/count]
    const target=lo[4]&&hi[4]?lo[4].map((v,i)=>v+u*(hi[4][i]-v)):null
    const distance=target?f.reduce((s,v,i)=>s+Math.abs(v-target[i])*[2,1,1,.3][i],0):0
    const score=target?-distance*100+support/count:edge+0.65*Math.abs(inside-outside)+8*support/count
    scored.push({cx,cy,rx:radius*w,ry,score:score+.15*canny/count,edge,canny:canny/count,texture:Math.abs(inside-outside),support:support/count})
   }
   scored.sort((a,b)=>b.score-a.score)
   const best=scored[0]
   if(!best||best.edge<4||best.support<.32)return invalid('Borda com baixa confiança')
   const other=scored.find(c=>Math.abs(c.rx-best.rx)>w*.025)
   quality.geometry=+best.support.toFixed(3)
   quality.texture=+Math.min(1,best.texture/20).toFixed(3)
   quality.boundary=+best.edge.toFixed(1)
   quality.canny=+best.canny.toFixed(3)
   quality.separation=other?+(best.score-other.score).toFixed(2):null
   if(other&&best.score-other.score<.6)return invalid('Limites concorrentes · confira a calibração')
   return finish(best.cx,best.cy,best.rx,best.ry,quality)
  }
  const contours=keep(new cv.MatVector()),hier=keep(new cv.Mat())
  cv.findContours(edges,contours,hier,cv.RETR_LIST,cv.CHAIN_APPROX_NONE)
  for(let i=0;i<contours.size();i++){
   const c=contours.get(i)
   try{
    if(c.rows<40)continue
    const box=cv.boundingRect(c)
    if(box.width<w*.12||box.height<h*.10)continue
    const e=cv.fitEllipse(c)
    // Rotação fornecida pelo OpenCV em graus, eixo local X de width.
    const [cx,cy]=[e.center.x,e.center.y],a=e.size.width/2,b=e.size.height/2
    if(a<1||b<1||Math.abs(cx/w-.49)>.16||cy/h<.30||cy/h>.89)continue
    const angle=e.angle*Math.PI/180,co=Math.cos(angle),si=Math.sin(angle)
    const rx=Math.sqrt(a*a*co*co+b*b*si*si),ry=Math.sqrt(a*a*si*si+b*b*co*co)
    if(rx/w<.065||rx/w>.51||ry/rx<.62||ry/rx>1.55)continue
    const data=c.data32S
    let err=0,count=0
    for(let j=0;j<data.length;j+=Math.max(2,Math.floor(data.length/160/2)*2)){
     const dx=data[j]-cx,dy=data[j+1]-cy
     const radius=Math.sqrt(((dx*co+dy*si)/a)**2+((-dx*si+dy*co)/b)**2)
     err+=Math.abs(radius-1);count++
    }
    err/=count
    if(err>.065)continue
    let boundary=0,inside=0,outside=0,valid=0
    function texture(x,y){
     const v=at(x,y)
     return (Math.abs(v-at(x+2,y))+Math.abs(v-at(x-2,y))+Math.abs(v-at(x,y+2))+Math.abs(v-at(x,y-2)))/4
    }
    for(let j=0;j<64;j++){
     const t=2*Math.PI*j/64,dx=a*Math.cos(t)*co-b*Math.sin(t)*si,dy=a*Math.cos(t)*si+b*Math.sin(t)*co
     const x=cx+dx,y=cy+dy
     if(x<4||x>=w-4||y<4||y>=h-4)continue
     const step=4/Math.max(5,Math.hypot(dx,dy))
     boundary+=Math.abs(at(cx+dx*(1-step),cy+dy*(1-step))-at(cx+dx*(1+step),cy+dy*(1+step)))
     inside+=texture(cx+dx*.85,cy+dy*.85)
     outside+=texture(cx+dx*1.15,cy+dy*1.15)
     valid++
    }
    if(valid<48)continue
    boundary/=valid;inside/=valid;outside/=valid
    const difference=Math.abs(inside-outside)
    // A textura pode ser mais forte em qualquer lado, inclusive com água parada.
    const score=boundary+1.8*difference-45*err-8*Math.abs(cx/w-.49)
    candidates.push({cx,cy,rx,ry,score,boundary,difference,err,inside})
   }finally{c.delete()}
  }
  candidates.sort((a,b)=>b.score-a.score)
  const best=candidates[0]
  if(!best)return invalid('Limite da água não identificado')
  quality.geometry=+Math.max(0,Math.min(1,1-best.err/.065)).toFixed(3)
  quality.texture=+Math.min(1,best.difference/12).toFixed(3)
  quality.boundary=+best.boundary.toFixed(1)
  // Elipses concorrentes de parede e água tornam a leitura ambígua.
  const other=candidates.find(c=>Math.abs(c.rx-best.rx)>w*.035)
  quality.separation=other?+(best.score-other.score).toFixed(2):null
  if(best.boundary<5||best.score<6)return invalid('Borda da água com baixa confiança')
  if(other&&best.score-other.score<1.2)return invalid('Limites concorrentes · confira a calibração')
  const {cx,cy,rx,ry}=best
  quality.provisional=true
  return finish(cx,cy,rx,ry,quality)
 }finally{for(const m of mats.reverse())m.delete()}
}
// Movimento temporal em regiões relativas à superfície, com compensação de brilho.
function inspectMotion(frames,v,w,h,regions=[]){
 if(!v.size||frames.length<2)return {flow:null,jets:[null,null]}
 const gray=frames.map(rgb=>{
  const a=new Float32Array(w*h)
  let mean=0
  for(let p=0;p<a.length;p++){a[p]=.299*rgb[3*p]+.587*rgb[3*p+1]+.114*rgb[3*p+2];mean+=a[p]}
  mean/=a.length
  for(let p=0;p<a.length;p++)a[p]-=mean
  return a
 })
 // Alteração ampla da cena impede atribuir movimento à entrada de água.
 for(let i=1;i<gray.length;i++){
  let change=0,count=0
  for(let y=4;y<Math.max(5,h*.25);y+=4)for(let x=4;x<w-4;x+=4){
   change+=Math.abs(gray[i][y*w+x]-gray[i-1][y*w+x]);count++
  }
  if(change/count>12)return {flow:null,jets:[null,null]}
 }
 function motion(box){
  const [l,t,r,b]=box,d=v.size*w,cx=v.cx*w,cy=v.cy*h
  let diff=0,count=0
  for(let y=Math.max(0,Math.round(cy+t*d));y<Math.min(h,cy+b*d);y++)
   for(let x=Math.max(0,Math.round(cx+l*d));x<Math.min(w,cx+r*d);x++){
    const p=y*w+x
    for(let i=1;i<gray.length;i++){diff+=Math.abs(gray[i][p]-gray[i-1][p]);count++}
   }
  return count<32?null:diff/count>9?true:diff/count<3?false:null
 }
 const jets=[0,1].map(i=>regions[i]?motion(regions[i]):null)
 return {jets,flow:jets.includes(true)?true:jets.length&&jets.every(x=>x===false)?false:motion([.245,-.06,.414,.118])}
}
if(typeof module!=='undefined')module.exports={inspectTank,inspectMotion,visionReady,describeBoundary}
