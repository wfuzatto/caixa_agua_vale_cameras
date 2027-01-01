const {describeBoundary,inspectTank,inspectMotion}=require('../web/assets/vision.js')
const fs=require('node:fs')
const [w,h,geometry]=JSON.parse(process.argv[2])
const raw=fs.readFileSync(0),n=w*h*3
;(async()=>{
 if(raw.length!==n*3)throw Error('Dimensão inválida')
 const frames=[0,1,2].map(i=>raw.subarray(i*n,(i+1)*n))
 for(const [i,g] of geometry.entries())g.push(await describeBoundary(frames[i?2:0],w,h,g))
 const result=[]
 for(const frame of frames)result.push(await inspectTank(frame,w,h,[],geometry))
 process.stdout.write(JSON.stringify({geometry,result,motion:inspectMotion(frames,result[1],w,h)}))
})().catch(e=>{console.error(e);process.exitCode=1})
