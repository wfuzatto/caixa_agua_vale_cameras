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
// A menor componente do tensor de gradientes separa ondulações em
// várias direções de uma borda linear como a parede ou a tubulação.
function waterBoundary(gray,w,h){
 const xx=new Float64Array(w*h),yy=new Float64Array(w*h),xy=new Float64Array(w*h)
 for(let y=1;y<h-1;y++){
  let a=0,b=0,c=0
  for(let x=1;x<w-1;x++){
   const i=y*w+x,u=gray[i+1]-gray[i-1],v=gray[i+w]-gray[i-w]
   xx[i]=xx[i-w]+(a+=u*u);yy[i]=yy[i-w]+(b+=v*v);xy[i]=xy[i-w]+(c+=u*v)
  }
 }
 const texture=new Float32Array(w*h)
 for(let y=6;y<h-6;y++)for(let x=6;x<w-6;x++){
  const p=y*w+x,d=5*w
  const sum=m=>m[p+d+5]-m[p+d-5]-m[p-d+5]+m[p-d-5]
  const a=sum(xx),b=sum(yy),c=sum(xy)
  const minor=(a+b-Math.sqrt((a-b)**2+4*c*c))/2
  texture[p]=Math.min(1,Math.max(0,(minor/100-8)/55))*Math.min(1,minor*5/(a+b+1))
 }
 const rays=Array.from({length:80},(_,i)=>[Math.cos(i*Math.PI/40),Math.sin(i*Math.PI/40)])
 function evaluate(cx,cy,rx,ry){
  if(rx<w*.065||rx>w*.52||cy-ry<-.06*h||cy+ry>h*1.08||ry/rx<.72||ry/rx>1.25)return null
  let density=0,score=0,n=0,votes=0,upper=0,left=0,right=0
  for(const [co,si] of rays){
   const dx=rx*co,dy=ry*si
   const sample=r=>{
    const x=Math.round(cx+dx*r),y=Math.round(cy+dy*r)
    return x<6||x>=w-6||y<6||y>=h-6?null:texture[y*w+x]
   }
   if(sample(.98)===null)continue
   const inner=(sample(.65)+sample(.8)+sample(.9))/3
   const rim=Math.max(sample(.985),sample(1),sample(1.02))
   const outer=(sample(1.06)+sample(1.1)+sample(1.16))/3
   const delta=.45*inner+.55*rim-outer
   density+=inner;score+=delta
   if(delta>.3){votes++;if(si<-.5)upper++;if(co<-.5)left++;if(co>.5)right++}
   n++
  }
  if(density<n*.27||n<52||votes<n*.35||upper<4||left<4||right<2)return null
  return {cx,cy,rx,ry,score:score/80+.15*votes/80+.15*rx/w+.15*density/n,support:votes/n}
 }
 let pool=[]
 function add(x,y,a,b){
  const c=evaluate(x,y,a,b)
  if(c)pool.push(c)
 }
 for(let d=.14;d<1.04;d+=.035){
  for(let x=.39;x<=.59;x+=.04)for(let y=.39;y<.87;y+=.035)
   for(const ratio of [.85,1,1.12])add(x*w,y*h,d*w/2,d*w/2*ratio)
 }
 for(const step of [6,3,1]){
  const top=pool.sort((a,b)=>b.score-a.score).slice(0,12)
  pool=top.slice()
  for(const c of top)for(const x of [-step,0,step])for(const y of [-step,0,step])
   for(const a of [-step,0,step])for(const b of [-step,0,step])
    add(c.cx+x,c.cy+y,c.rx+a,c.ry+b)
 }
 const best=pool.sort((a,b)=>b.score-a.score)[0]
 // Em profundidade, os reflexos se concentram no miolo. Use a textura
 // como semente e procure a transição para a parede em volta dela.
 if(best&&best.rx<w*.21&&best.score>.52){
  const rim=deepBoundary(gray,texture,w,h,rays,best)
  if(rim)return rim
 }
 return best&&best.score>.80?best:null
}

function deepBoundary(gray,texture,w,h,rays,seed){
 const candidates=[]
 const clamp=x=>Math.min(1,Math.max(0,x))
 function test(cx,cy,rx,ry){
  if(rx<w*.065||rx>w*.24||ry<.72*rx||ry>1.24*rx||cy-ry<0||cy+ry>=h)return
  let n=0,contrast=0,wet=0,dry=0,dark=0,score=0
  const sectors=new Uint8Array(8)
  for(let i=0;i<rays.length;i++){
   const [co,si]=rays[i],x=rx*co,y=ry*si
   if(cx+x*1.2<6||cx+x*1.2>=w-6||cy+y*1.2<6||cy+y*1.2>=h-6)continue
   const at=r=>Math.round(cy+y*r)*w+Math.round(cx+x*r)
   const base=Math.min(gray[at(.91)],gray[at(.95)],gray[at(.98)])
   const near=gray[at(1.06)],far=gray[at(1.14)]
   const gain=Math.min(near,far)-base
   const scale=Math.max(4,base*.25)
   const inner=(texture[at(.55)]+texture[at(.72)]+texture[at(.85)])/3
   const outer=(texture[at(1.10)]+texture[at(1.18)])/2
   const edge=Math.max(texture[at(.96)],texture[at(1)],texture[at(1.03)])
   wet+=inner;dry+=outer;dark+=base<60?1:0
   if(gain>=scale*.6&&outer<.45){contrast++;sectors[Math.floor(i/10)]++}
   score+=.45*clamp(gain/scale)+.25*edge+.3*inner-.6*outer
   n++
  }
  if(n<60||dark<n*.65||wet<n*.32||dry>n*.28||contrast<n*.38||
     sectors.filter(count=>count>=3).length<5)return
  candidates.push({cx,cy,rx,ry,score:score/n,support:contrast/n,texture:wet/n,deep:true})
 }
 const base=(seed.rx+seed.ry)/2
 for(const scale of [.95,1.1,1.25,1.4,1.55,1.7])
  for(const ratio of [.82,.92,1,1.1])
   for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++)
    test(seed.cx+dx*base*.14,seed.cy+dy*base*.14,scale*base,ratio*scale*base)
 for(const step of [4,2,1]){
  const top=candidates.sort((a,b)=>b.score-a.score).slice(0,5)
  for(const c of top)for(const x of [-step,0,step])for(const y of [-step,0,step])
   for(const a of [-step,0,step])for(const b of [-step,0,step])
    test(c.cx+x,c.cy+y,c.rx+a,c.ry+b)
 }
 const best=candidates.sort((a,b)=>b.score-a.score)[0]
 return best&&best.score>.42?best:null
}

// Assinatura reduzida em tons de cinza, normalizada para exposição.
function jetSignature(rgb,w,h){
 const n=32,values=[]
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  let sum=0,count=0
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){
   const px=Math.min(w-1,Math.floor((x+(i+.5)/4)*w/n))
   const py=Math.min(h-1,Math.floor((y+(j+.5)/4)*h/n)),p=(py*w+px)*3
   sum+=.299*rgb[p]+.587*rgb[p+1]+.114*rgb[p+2];count++
  }
  values.push(sum/count)
 }
 const mean=values.reduce((a,b)=>a+b,0)/values.length
 const sd=Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/values.length)||1
 return values.map(v=>Math.round(Math.max(0,Math.min(255,128+40*(v-mean)/sd))))
}
function compareJet(rgb,w,h,refs){
 if(!refs||refs.length!==2||refs.some(r=>!r||r.signature?.length!==1024))return null
 const [off,on]=refs.map(r=>r.signature),sample=jetSignature(rgb,w,h)
 const indices=off.map((v,i)=>i).sort((a,b)=>Math.abs(on[b]-off[b])-Math.abs(on[a]-off[a])).slice(0,64)
 let a=0,b=0,weight=0
 for(const i of indices){
  const delta=on[i]-off[i],z=Math.abs(delta)
  if(z<8)continue
  weight+=z;a+=z*Math.abs(sample[i]-off[i]);b+=z*Math.abs(sample[i]-on[i])
 }
 if(!weight)return null
 a/=weight;b/=weight
 const separation=indices.reduce((s,i)=>s+Math.abs(on[i]-off[i]),0)/indices.length
 if(separation<12||Math.min(a,b)>separation*.65||Math.abs(a-b)<separation*.2)return null
 return {active:b<a,confidence:+(Math.abs(a-b)/separation).toFixed(3)}
}
async function inspectTank(rgb,w,h,regions=[],geometry=[],jetRefs=[],fixedRegions=false){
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
 const invalid=reason=>{
  quality.visibility='insuficiente'
  const ref=sd>=3&&clipped/n<=.985?compareJet(rgb,w,h,jetRefs):null
  if(ref)quality.jetReferenceConfidence=ref.confidence
  return {size:null,reason,quality,flow:ref?ref.active:null,jets:[null,null],regions}
 }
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

  const finish=(cx,cy,rx,ry,quality)=>{
   const result={size:+(2*rx/w).toFixed(5),cx:cx/w,cy:cy/h,
    top:Math.max(0,(cy-ry)/h),bottom:Math.min(1,(cy+ry)/h),quality,regions,reason:null,algorithm:2}
   const areas=fixedRegions?regions.map(([l,t,r,b])=>[
    (l-result.cx)/result.size,(t-result.cy)*h/(result.size*w),
    (r-result.cx)/result.size,(b-result.cy)*h/(result.size*w)]):regions
   result.regions=regions;result.fixedRegions=fixedRegions
   const jet=inspectJet(gray,w,h,result,areas)
   const ref=compareJet(rgb,w,h,jetRefs)
   if(ref){
    result.quality.jetReferenceConfidence=ref.confidence
    jet.flow=ref.active
   }
   return Object.assign(result,jet)
  }
  const water=waterBoundary(gray,w,h)
  if(water){
   quality.water=+water.score.toFixed(3)
   quality.geometry=+water.support.toFixed(3)
   quality.texture=+Math.min(1,water.texture??water.score).toFixed(3)
   quality.provisional=geometry.length!==2
  }
  function measuredWater(){
   return finish(water.cx,water.cy,water.rx,water.ry,quality)
  }
  if(water&&geometry.length!==2)return measuredWater()
  // Cada referência descreve a elipse da água na imagem. Coordenadas em unidades de largura.
  if(geometry.length===2){
   const [lo,hi]=geometry,low=lo[2]/2,high=hi[2]/2
   if(!(low>0&&high>low))return invalid('Referências geométricas inválidas')
   if(water){
    const u=(water.rx/w-low)/(high-low)
    const x=lo[0]+u*(hi[0]-lo[0]),y=lo[1]+u*(hi[1]-lo[1])
    if(Math.hypot(water.cx/w-x,water.cy/h-y)>.19)
     return invalid('Posição da água incompatível com a calibração')
   }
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
    scored.push({cx,cy,rx:radius*w,ry,distance:target?distance:null,score:score+.15*canny/count,edge,canny:canny/count,texture:Math.abs(inside-outside),support:support/count})
   }
   scored.sort((a,b)=>b.score-a.score)
   const best=scored[0]
   if(water&&best&&best.distance!==null&&best.distance<.001&&best.support>.32&&Math.abs(best.rx-water.rx)<w*.065)return finish(best.cx,best.cy,best.rx,best.ry,quality)
   // Em baixa luz, a assinatura de brilho muda mesmo com a água parada.
   // Prefira a borda confirmada à semelhança com outra altura da curva.
   if(water&&(water.deep||!best||Math.abs(best.rx-water.rx)>w*.035||
      Math.abs(best.cy-best.ry-water.cy+water.ry)>h*.08)){
    if(water.rx/w<low-.025||water.rx/w>high+.065)
     return invalid('Coroa da água fora da calibração')
    return measuredWater()
   }
   if(!best||best.edge<4||best.support<.32)return invalid('Borda com baixa confiança')
   if(!water){
    // Água parada pode ser lisa. Exigir mudança persistente entre as
    // faixas internas e externas, em vez de um pico estreito de brilho.
    let positive=0,negative=0,seen=0
    for(let i=0;i<64;i++){
     const angle=i*Math.PI/32,dx=best.rx*Math.cos(angle),dy=best.ry*Math.sin(angle)
     const x=best.cx+dx*1.14,y=best.cy+dy*1.14
     if(x<1||y<1||x>=w-1||y>=h-1)continue
     const sample=r=>gray[Math.round(best.cy+dx*r)*w+Math.round(best.cx+dy*r)]
     const diff=medianVision([.78,.82,.86,.90,.94].map(sample))-medianVision([1.05,1.07,1.09,1.11,1.14].map(sample))
     if(diff>8)positive++
     if(diff< -8)negative++
     seen++
    }
    if(seen<24||Math.max(positive,negative)<seen*.62)return invalid('Coroa sem confirmação · possível anel da parede')
   }
   const other=scored.find(c=>Math.abs(c.rx-best.rx)>w*.025)
   quality.geometry=+best.support.toFixed(3)
   quality.texture=+Math.min(1,best.texture/20).toFixed(3)
   quality.boundary=+best.edge.toFixed(1)
   quality.canny=+best.canny.toFixed(3)
   quality.separation=other?+(best.score-other.score).toFixed(2):null
   if(other&&best.score-other.score<.6)return invalid('Limites concorrentes · confira a calibração')
   return finish(best.cx,best.cy,best.rx,best.ry,quality)
  }
  return invalid('Coroa da água sem confirmação de textura')
 }finally{for(const m of mats.reverse())m.delete()}
}
// Contraste relativo ao próprio quadro. Uma tubulação clara deve vir da
// periferia em direção à caixa. O brilho do tubo não conta como jato.
function inspectJet(gray,w,h,v,regions=[]){
 const cx=v.cx*w,cy=v.cy*h,d=v.size*w,ry=(v.bottom-v.top)*h/2
 const jets=[null,null],unknown={flow:null,jets}
 if(!d||ry<10)return unknown
 const stride=w+1,sum=new Float64Array(stride*(h+1))
 for(let y=0;y<h;y++){
  let line=0
  for(let x=0;x<w;x++){
   const p=y*stride+x+1
   sum[p+stride]=sum[p]+(line+=gray[y*w+x])
  }
 }
 function mean(x,y,r){
  x=Math.round(x);y=Math.round(y)
  const l=Math.max(0,x-r),t=Math.max(0,y-r),a=Math.min(w,x+r+1),b=Math.min(h,y+r+1)
  if(l>=a||t>=b)return 0
  return (sum[b*stride+a]-sum[t*stride+a]-sum[b*stride+l]+sum[t*stride+l])/((a-l)*(b-t))
 }
 const smooth=new Uint8Array(w*h),hist=new Uint32Array(256)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)hist[smooth[y*w+x]=Math.round(mean(x,y,4))]++
 let peak=255,count=0
 while(peak>0&&(count+=hist[peak])<w*h*.005)peak--
 if(peak<45)return unknown
 const queue=new Int32Array(w*h),pipes=[]
 for(let i=0;i<smooth.length;i++){
  if(smooth[i]<peak*.7)continue
  let n=1,outer=0,tip=Infinity,x0=0,y0=0,ex=0,ey=0
  queue[0]=i;smooth[i]=0
  for(let j=0;j<n;j++){
   const p=queue[j],x=p%w,y=Math.floor(p/w)
   const dist=Math.hypot(x-cx,y-cy)
   if(dist<tip){tip=dist;x0=x;y0=y}
   if(x===0||y===0||x===w-1||y===h-1){outer++;ex+=x;ey+=y}
   for(const q of [p-w,p+w,x?p-1:-1,x<w-1?p+1:-1]){
    if(smooth[q]>=peak*.7){smooth[q]=0;queue[n++]=q}
   }
  }
  if(n<.002*w*h||n>.12*w*h||outer<10||tip<.28*d||tip>1.65*d)continue
  ex/=outer;ey/=outer
  const span=Math.hypot(ex-x0,ey-y0)
  if(span<w*.09||span*span<n*.95)continue
  const ux=(x0-ex)/span,uy=(y0-ey)/span
  if((ux*(cx-x0)+uy*(cy-y0))/tip<.65)continue
  pipes.push({x0,y0,ux,uy,tip})
 }
 const found=[]
 for(const {x0,y0,ux,uy,tip} of pipes){
  let best=null,near=0
  // Procure um caminho contínuo da boca até o impacto, inclusive oblíquo.
  for(let j=-12;j<=12;j++){
   const a=Math.atan2(uy,ux)+j*.075,x=Math.cos(a),y=Math.sin(a)
   if(x*(cx-x0)+y*(cy-y0)<.22*tip)continue
   let total=0,bright=0,gap=0,run=0
   for(let k=8;k<=Math.min(tip,d*.96);k+=3){
    const px=x0+k*x,py=y0+k*y
    if(px<6||py<6||px>=w-6||py>=h-6)break
    const core=mean(px,py,3)
    const side=(mean(px+16*y,py-16*x,4)+mean(px-16*y,py+16*x,4))/2
    const contrast=(core-side)/peak
    if(k>=14&&k<=32)near=Math.max(near,contrast)
    const hit=contrast>.105&&core>peak*.235
    if(hit){bright++;run=0}else gap=Math.max(gap,++run)
    total++
    if(k<23||Math.hypot((px-cx)*2/d,(py-cy)/ry)>1.02)continue
    const impact=mean(px,py,7)/peak
    const score=bright/total+impact-gap*.06
    if(!best||score>best.score)best={score,k,px,py,impact,gap,ratio:bright/total}
   }
  }
  if(!best)continue

  const angle=Math.atan2(best.py-y0,best.px-x0)
  const dx=Math.cos(angle),dy=Math.sin(angle)
  const sideMean=(offset)=>mean(best.px+offset*dy,best.py-offset*dx,3)
  const spread=(sideMean(-11)+sideMean(11))/2/peak
  const center=mean(best.px,best.py,3)/peak
  const shaft=mean(x0+dx*best.k*.5,y0+dy*best.k*.5,3)/peak
  // O impacto deve se alargar e clarear. Uma faixa uniforme também
  // pode ser um cabo, o prolongamento do tubo ou um reflexo.
  const splash=spread>.26&&center>shaft+.05
  const active=splash&&best.ratio>=.68&&best.gap<=4&&best.impact>.36?true:
   near<.09&&best.ratio<.25?false:null
  const {px,py}=best
  const box=[(Math.min(x0,px)-9-cx)/d,(Math.min(y0,py)-9-cy)/d,
   (Math.max(x0,px)+9-cx)/d,(Math.max(y0,py)+9-cy)/d]
  found.push({active,box,score:best.score,x0,y0,px,py})
 }
 if(!found.length)return unknown
 // Atribuir A/B somente quando a trajetória cruza a área configurada.
 // Evita declarar fechada uma segunda entrada que saiu do enquadramento.
 const combine=items=>items.some(p=>p.active===true)?true:
  items.length&&items.every(p=>p.active===false)?false:null
 for(const [i,[l,t,r,b]] of regions.entries()){
  jets[i]=combine(found.filter(({x0,y0,px,py})=>{
   for(let k=1;k<=20;k++){
    const x=(x0+(px-x0)*k/20-cx)/d,y=(y0+(py-y0)*k/20-cy)/d
    if(x>=l&&x<=r&&y>=t&&y<=b)return true
   }
   return false
  }))
 }
 const main=found.sort((a,b)=>b.score-a.score)[0]
 v.quality.jetBox=main.box.map(q=>+q.toFixed(4))
 return {flow:combine(found),jets}
}


if(typeof module!=='undefined')module.exports={jetSignature,compareJet,inspectTank,inspectJet,visionReady,describeBoundary}
