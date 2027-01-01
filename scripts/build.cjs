const fs=require('node:fs'),path=require('node:path')
const src=require.resolve('@techstark/opencv-js')
fs.copyFileSync(src,path.join(__dirname,'../web/assets/opencv.js'))
console.log('OpenCV.js preparado')
