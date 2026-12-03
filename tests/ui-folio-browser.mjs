/** Real v0.2 browser flows. Run after npm run build; no time injection unless separate test says so. */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createReadStream,statSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const archive=process.env.BR_SCREENSHOTS??'/tmp/br-v02-folio-evidence';
const dist=path.resolve(process.env.BR_TEST_DIST??'dist');
const type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json'};
await mkdir(archive,{recursive:true});
const server=createServer((req,res)=>{
 try{
  const p=path.resolve(dist,'.'+new URL(req.url??'/', 'http://127.0.0.1').pathname);
  assert(p===dist||p.startsWith(dist+path.sep));
  const file=statSync(p).isDirectory()?path.join(p,'index.html'):p;
  res.setHeader('content-type',type[path.extname(file)]??'application/octet-stream');
  createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch {res.statusCode=404;res.end('not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser,page;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
 page=await browser.newPage({viewport:{width:1280,height:720}});
 page.setDefaultTimeout(15000);
 const base='http://127.0.0.1:'+server.address().port+'/';
 const errors=[],remote=[],missing=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('blob:'))remote.push(r.url());});
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/sw.js'))missing.push(r.url());});
 const capture=name=>page.screenshot({path:path.join(archive,name+'.png'),animations:'disabled'});
 const nav=k=>page.locator('.br-main-nav [data-route="'+k+'"]').click();
 const confirm=()=>page.getByRole('dialog').locator('button[type=submit]').click();
 const dimensions=[[360,800],[390,844],[430,932],[1280,720],[1920,1080],[3440,1440]];
 await page.goto(base);
 await page.getByRole('button',{name:'展開手札',exact:true}).waitFor();
 await capture('01-title-1280');
 await page.getByRole('button',{name:'展開手札',exact:true}).click();
 await page.getByRole('dialog').getByText('林舟',{exact:true}).waitFor();
 await capture('02-protagonist-1280');
 await confirm();
 await page.getByRole('heading',{name:'苔橋鎮',level:1}).waitFor();
 const checkout=async function(){
  await page.locator('[data-plan-open]').first().click();
  await page.getByRole('heading',{name:'規劃遠征',level:1}).waitFor();
  await page.getByRole('button',{name:'整備這趟遠征',exact:true}).first().click();
  await page.getByRole('button',{name:'檢視行程與返城',exact:true}).click();
  await page.getByRole('button',{name:'正式出征',exact:true}).evaluate(b=>new Promise((ok,no)=>{
   const expires=performance.now()+10000;
   const probe=()=>{const seen=document.querySelector('[data-ui="launch"]');if(seen&&!seen.disabled)ok();else if(performance.now()>expires)no(Error(document.querySelector('[data-plan-estimate]')?.textContent??'no ETA'));else setTimeout(probe,50);};
   probe();
  }));
  await page.getByText('預計返城',{exact:true}).waitFor();
  const text=await page.locator('[data-plan-estimate]').innerText();
  assert.match(text,/前往目的地/);assert.match(text,/探索路線移動/);assert.match(text,/戰鬥預留/);assert.match(text,/返程/);
  assert.doesNotMatch(await page.locator('.br-eta span').innerText(),/無法/);
  return text;
 };
 for(const [w,h] of dimensions){
  await page.setViewportSize({width:w,height:h});
  for(const key of ['town','party','map','journal','expedition']){
   await nav(key);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Horizontal overflow at ${w} /${key}`);
   if(key==='town'||[390,1280].includes(w))await capture(`03-${key}-${w}`);
  }
  await nav('town');await checkout();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Planner overflow at ${w}`);
  await capture(`04-plan-review-${w}`);
 }
 for(const [w,h] of [[390,844],[1280,720]]){
  await page.setViewportSize({width:w,height:h});
  for(const service of ['recruit','shop','heal','learn','quests','bag','tactics']){
   await nav('town');
   const tile=page.locator('.br-town-tile[data-route="'+service+'"]');
   assert.equal(await tile.count(),1,'missing '+service+' tile');
   await tile.click();
   await page.locator('.br-service-cover h1').waitFor();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),service+' overflow at '+w);
   await capture('03-service-'+service+'-'+w);
  }
  await nav('party');
  for(const part of ['gear','training']){
   await page.locator('[data-person-tab="'+part+'"]').click();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),part+' overflow at '+w);
   await capture('03-person-'+part+'-'+w);
  }
  await page.getByRole('button',{name:'更多',exact:true}).click();
  await page.locator('#br-content [data-route="chronicle"]').click();
  await capture('03-chronicle-'+w);
  await page.getByRole('button',{name:'更多',exact:true}).click();
  await page.locator('#br-content [data-route="settings"]').click();
  await capture('03-settings-'+w);
 }
 await page.setViewportSize({width:390,height:844});
 await nav('map');
 await page.getByRole('button',{name:'放大地圖'}).click();
 assert(await page.locator('[data-map-viewport]').evaluate(el=>el.scrollWidth>el.clientWidth));
 await page.getByRole('button',{name:'重設地圖比例'}).click();
 await page.locator('.br-map-point[data-node]').filter({hasText:/礦坑/}).first().click();
 await page.locator('.br-map-details').getByRole('heading',{name:/礦坑/}).waitFor();
 await page.locator('.br-map-details').getByRole('button',{name:'規劃遠征',exact:true}).click();
 await page.getByRole('heading',{name:'準備怎麼走？',exact:true}).waitFor();
 await capture('05-map-to-plan-390');
 // Change the authoritative route inputs and ensure preview recomputes.
 await page.getByText('預計返城',{exact:true}).waitFor();
 const previous=await page.locator('[data-plan-estimate] .br-total').innerText();
 const depth=page.locator('select[name="depth"]');
 if(await depth.locator('option').count()>1)await depth.selectOption({index:1});
 await page.getByRole('button',{name:'檢視行程與返城',exact:true}).click();
 await page.waitForFunction(prior=>{
  const e=document.querySelector('[data-plan-estimate] .br-total');const button=document.querySelector('[data-ui="launch"]');
  return button&&!button.disabled&&e&&e.innerText!==prior;
 },previous);
 await page.getByRole('button',{name:'正式出征',exact:true}).click();
 await page.getByRole('dialog').getByText(/預估返城/).waitFor();
 await confirm();
 await page.getByText('何時能回來？',{exact:true}).waitFor();
 await capture('06-trip-390');
 await page.setViewportSize({width:1280,height:720});
 await capture('06-trip-1280');
 const main=page.locator('#br-content');
 assert.doesNotMatch(await main.innerText(),/敵方即時|敵方站位/);
 if(process.env.BR_REAL_TRAVEL==='1'){
  await main.getByRole('heading',{name:'行進中',exact:true}).waitFor();
  await main.getByRole('button',{name:'請求安全返程',exact:true}).click();await confirm();
  await page.getByRole('heading',{name:'遠征結算',level:1}).waitFor({timeout:800000});
  assert.match(await main.innerText(),/實際返城/);
  await capture('07-real-return-1280');
  await page.setViewportSize({width:390,height:844});await capture('07-real-return-390');
 }
 let simulatedSummary;
 if(process.env.BR_ISOLATED_CLOCK==='1'){
  // Browser, origin and IndexedDB are newly created by this test. Only the test's Worker wall input is injected.
  // This is not a live 1:1 playthrough, and never changes settings or a durable game clock.
  assert.notEqual(process.env.BR_REAL_TRAVEL,'1','Use separate runs for actual and injected elapsed time');
  const worker=page.workers()[0];
  assert(worker,'missing actual simulation Worker');
  await worker.evaluate(()=>{const now=Date.now.bind(Date);Date.now=()=>now()+80*60*1000;});
  await page.getByRole('heading',{name:'遠征結算',level:1}).waitFor({timeout:90000});
  simulatedSummary=await page.locator('.br-settlement').innerText();
  assert.match(simulatedSummary,/實際返城/);
  await capture('08-test-clock-settlement-1280');
  await nav('journal');
  assert(await page.locator('.br-log>li').count()>0,'expected actual saved expedition history');
  await capture('08-test-clock-journal-1280');
  const detail=page.locator('.br-log details').first();
  if(await detail.count()){
   await detail.locator(':scope > summary').click();
   await capture('08-test-clock-action-detail-1280');
   await page.setViewportSize({width:390,height:844});
   await capture('08-test-clock-action-detail-390');
  }
 }
 assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);assert.deepEqual(missing,[]);
 console.log(JSON.stringify({status:'PASS',dimensions,planFromTown:true,planFromMap:true,actualLaunch:true,realTravel:process.env.BR_REAL_TRAVEL==='1',isolatedClock:Boolean(simulatedSummary),simulatedSummary,screenshots:archive}));
}catch(e){
 if(page){console.error(await page.locator('body').innerText());await page.screenshot({path:path.join(archive,'failure.png')});}
 throw e;
}finally{
 await browser?.close();server.close();
}
