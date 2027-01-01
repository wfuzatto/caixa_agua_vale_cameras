const {chromium}=require('playwright'), assert=require('node:assert/strict')
const fs=require('node:fs')
const [url,creds,photos,output]=process.argv.slice(2)
const user=JSON.parse(fs.readFileSync(creds))
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const page=await browser.newPage({viewport:{width:1440,height:960}})
 page.setDefaultTimeout(7000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('401'))console.log(m.text())})
 await page.goto(url)
 await page.fill('[name=login]:visible',user.login)
 await page.fill('[name=password]:visible',user.password)
 await page.click('#login button')
 await page.waitForSelector('#shell:visible')
 await page.click('[data-page=photos]')
 if(!await page.locator('#gallery button').count()){
 for(const name of ['empty','full','middle']){
  await page.setInputFiles('#file',photos+'/'+name+'.png')
  await page.waitForSelector('#save:visible')
  console.log(name,await page.textContent('#result'))
  await page.click('#save')
  await page.waitForSelector('#analysis',{state:'hidden'})
  await page.waitForTimeout(350)
 }
 }
 console.log('refs',await page.textContent('#gallery'))
 assert.ok(await page.locator('#gallery button').count()>=3)
 await page.locator('#gallery button').first().click()
 await page.waitForSelector('dialog[open]');await page.keyboard.press('Escape')
 await page.click('[data-page=settings]')
 if(!await page.locator('#settings details').first().evaluate(el=>el.open))await page.click('#settings summary')
 const ids=await page.evaluate(()=>[.21667,.87292].map(goal=>String(state.refs.filter(r=>r.vision.size).sort((a,b)=>Math.abs(a.vision.size-goal)-Math.abs(b.vision.size-goal))[0].id)))
 await page.locator('#calPhotoGallery [data-side=low][data-id="'+ids[0]+'"]').click()
 await page.locator('#calPhotoGallery [data-side=high][data-id="'+ids[1]+'"]').click()
 for(const side of ['low','high']){
  const canvas=page.locator('#'+side+'Img')
  await canvas.waitFor({state:'visible'})
  await canvas.scrollIntoViewIfNeeded()
  const b=await canvas.boundingBox()
  const margin=side==='low'?.4:.1
  await page.mouse.move(b.x+b.width*margin,b.y+b.height*margin);await page.mouse.down()
  await page.mouse.move(b.x+b.width*(1-margin),b.y+b.height*(1-margin),{steps:8});await page.mouse.up()
 }
 await page.click('#applyPics')
 await page.waitForFunction(()=>geometry.length===2&&geometry.every(g=>g.length===5))
 assert.ok((await page.inputValue('[name=points]')).endsWith(' 30'))
 await page.screenshot({path:output+'/limits.png',fullPage:true})
 await page.click('[data-page=home]')
 await page.waitForTimeout(600)
 await page.screenshot({path:output+'/desktop.png',fullPage:true})
 // Older readings may have no localized outlet. Never draw a guessed box.
 const checkOverlay=async()=>{
  await page.waitForSelector('#preview .jetOverlay')
  const expected=await page.locator('#preview .frame').evaluate(el=>{
   const v=JSON.parse(decodeURIComponent(el.dataset.vision))
   return v.regions?.length||(v.quality?.jetBox?1:0)
  })
  await page.waitForFunction(()=>document.querySelector('#preview img').naturalWidth>0)
  assert.equal(await page.locator('#preview .jetOverlay rect').count(),expected)
 }
 await checkOverlay()
 assert.equal(await page.locator('#preview .jetTag').count(),0)
 assert.equal(await page.locator('#preview .jetOverlay text').count(),0)
 await page.click('#overlay')
 assert.equal(await page.locator('#preview .jetOverlay').count(),0)
 await page.click('#overlay')
 await checkOverlay()
 await page.click('[data-page=camera]')
 await page.setInputFiles('#simFile',photos+'/middle.png')
 await page.waitForSelector('#simView .jetOverlay rect')
 assert.match(await page.textContent('#simResult'),/Jato visível/)
 await page.click('#simClear')
 await page.click('[data-page=home]')
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:844})
  await page.waitForTimeout(450)
  if(width===390)await page.screenshot({path:output+'/mobile.png',fullPage:true})
  for(const p of ['home','history','alerts','photos','settings','manage','camera']){
    await page.click('[data-page='+p+']')
    await page.waitForTimeout(120)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),p+' overflow '+width)
  }
  await page.click('[data-page=home]')
 }
 await page.click('#logout');await page.waitForSelector('#signin:visible')
 assert.deepEqual(errors,[])
 console.log('QA navegador OK')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
