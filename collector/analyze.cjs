const {inspectTank}=require('../web/assets/vision.js')
const data=require('node:fs').readFileSync(0)
const [w,h,regions,frames=1,geometry=[],jetRefs=[],fixedRegions=false]=JSON.parse(process.argv[2])
if(data.length!==w*h*3*frames)throw Error('Dimensão RGB inválida')
;(async()=>{
 // Older collectors can still send a burst during an upgrade.
 const start=Math.floor(frames/2)*w*h*3
 const v=await inspectTank(data.subarray(start,start+w*h*3),w,h,regions,geometry,jetRefs,fixedRegions)
 process.stdout.write(JSON.stringify(v))
})().catch(e=>{console.error(e);process.exitCode=1})
