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
 await page.click('#settings summary')
 const ids=await page.evaluate(()=>[.21667,.87292].map(goal=>String(state.refs.filter(r=>r.vision.size).sort((a,b)=>Math.abs(a.vision.size-goal)-Math.abs(b.vision.size-goal))[0].id)))
 await page.selectOption('#lowPic',ids[0])
 await page.selectOption('#highPic',ids[1])
 await page.click('#applyPics')
 assert.match(await page.inputValue('[name=points]'),/^0\.2\d+ 0\n0\.8\d+ 30$/)
 await page.screenshot({path:output+'/limits.png',fullPage:true})
 await page.click('[data-page=home]')
 await page.waitForTimeout(600)
 await page.screenshot({path:output+'/desktop.png',fullPage:true})
 await page.click('#overlay');await page.click('#overlay')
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
