const {jetSignature,compareJet}=require('../web/assets/vision.js')
const w=320,h=320,off=new Uint8Array(w*h*3),on=new Uint8Array(w*h*3)
for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<3;c++){
 let p=(y*w+x)*3+c
 off[p]=on[p]=80+((x*3+y*2)%80)
 if(x>210&&x<250&&y>190&&y<230)on[p]=220
}
const refs=[off,on].map((rgb,i)=>({id:i+1,signature:jetSignature(rgb,w,h)}))
if(compareJet(off,w,h,refs)?.active!==false||compareJet(on,w,h,refs)?.active!==true)throw Error('Referências')
if(compareJet(off,w,h,[refs[0],refs[0]])!==null)throw Error('Referências iguais')
console.log('Referências OK')
