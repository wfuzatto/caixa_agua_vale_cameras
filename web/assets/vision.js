// Medidas normalizadas pela largura da imagem. A câmera olha para o fundo.
function inspectTank(rgb,w,h,regions=[]) {
  const blue=new Uint8Array(w*h), spray=new Uint8Array(w*h)
  let edges=0,wall=0,light=0
  for(let p=0;p<w*h;p++){
    const r=rgb[p*3],g=rgb[p*3+1],b=rgb[p*3+2]
    blue[p]=b>r+9 && b>r*1.14 && g>r*1.03 && b>22 && b>g*.90
    spray[p]=b>128 && b>r+9 && g>r && b-r<90
    if(g>b+14 || r>b+15)wall++
    light+=g
    if(p%w && Math.abs(g-rgb[3*p-2])>15)edges++
  }
  const n=w*h
  const invalid=reason=>({reason,flow:null,jets:[null,null],size:null})
  if(light/n<18||light/n>238||wall/n<.025||edges/n<.005)return invalid('Luz, foco ou parede insuficiente')
  // Reconstruir segmentos contíguos, tolerando reflexos, cordas e flutuadores.
  let rows=[]
  for(let y=0;y<h;y++){
    let start=-1,last=-1,count=0,best=null
    for(let x=0;x<=w;x++){
      if(x<w&&blue[y*w+x]){
        if(start<0)start=x
        last=x;count++
      }else if(start>=0&&(x-last>w*.045||x===w)){
        const span=last-start+1
        if(start<w*.55&&last>w*.4&&span>w*.09&&count>span*.48&&(!best||span>best.span))
          best={span,y,x:(last+start)/2}
        start=-1;count=0
      }
    }
    if(best)rows.push(best)
  }
  if(rows.length<.12*h)return invalid('Superfície não identificada')
  const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]
  const wide=rows.slice().sort((a,b)=>b.span-a.span).slice(0,Math.ceil(rows.length*.18))
  const d=median(wide.map(r=>r.span)),cx=median(wide.map(r=>r.x))
  const top=rows[1].y,bottom=rows.at(-2).y,cy=(top+bottom)/2
  if(Math.abs(cx/w-.49)>.105||cy/h<.38||cy/h>.86||
     (bottom-top)/d<.68||(bottom-top)/d>1.38||rows.length/(bottom-top)<.78)
    return invalid('Geometria fora do enquadramento')
  // Faixas em coordenadas relativas ao centro e diâmetro aparente da água.
  function band([left,upper,right,lower],custom=false){
    let total=0,bright=0,water=0,contrast=0
    for(let y=Math.round(cy+d*upper);y<cy+d*lower;y++)
      for(let x=Math.round(cx+d*left);x<cx+d*right;x++){
        if(x<1||x>=w||y<0||y>=h)continue
        let p=y*w+x
        total++;bright+=spray[p];water+=blue[p]
        if(spray[p]&&Math.abs(rgb[p*3+1]-rgb[p*3-2])>8)contrast++
      }
    if(total<16||water/total<.20)return null
    if(bright/total>.07&&contrast/total>.014)return true
    return bright/total<.025&&custom?false:null
  }
  const jets=[0,1].map(i=>regions[i]?band(regions[i],true):null)
  const impact=band([.245,-.06,.414,.118])
  const flow=jets.includes(true)||impact===true?true:jets.every(v=>v===false)?false:null
  return {size:+(d/w).toFixed(5),cx:cx/w,cy:cy/h,top:top/h,bottom:bottom/h,flow,jets,regions,reason:null}
}
if(typeof module!=='undefined')module.exports=inspectTank
