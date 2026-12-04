/** Local mobile touch audit: clean browser profiles, no test-clock manipulation. Run after Vite or complete build. */
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
const dist=path.resolve(process.env.BR_TEST_DIST??'dist');
const screenshots=process.env.BR_SCREENSHOTS??'../beyondrealm-mobile-output/screenshots';
await mkdir(screenshots,{recursive:true});
const type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json'};
const server=createServer(async (req,res)=>{
 try {
  const filename=path.resolve(dist,'.'+new URL(req.url??'/', 'http://127.0.0.1').pathname);
  assert(filename===dist||filename.startsWith(dist+path.sep));
  const file=filename===dist?path.join(dist,'index.html'):filename;
  res.setHeader('Content-Type',type[path.extname(file)]??'application/octet-stream');
  res.end(await readFile(file));
 }catch {res.statusCode=404;res.end('not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
 for(const [width,height] of [[320,568],[360,800],[390,844],[430,932],[667,375]]){
  const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true});
  const page=await context.newPage(),errors=[],missing=[];
  const base='http://127.0.0.1:'+server.address().port+'/';
  page.on('pageerror',err=>errors.push(String(err)));
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/sw.js'))missing.push(r.url());});
  const content=page.locator('#br-content'), dialog=page.getByRole('dialog');
  const nav=k=>page.locator('.br-main-nav [data-route="'+k+'"]').tap();
  const snap=k=>page.screenshot({path:path.join(screenshots,width+'-'+k+'.png'),animations:'disabled'});
  const fit=async label=>{
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' overflow '+label);
   assert(await content.locator('h1').isVisible(),width+' no heading '+label);
  };
  await page.goto(base);await page.getByRole('button',{name:'展開手札',exact:true}).tap();
  await dialog.locator('button[type=submit]').tap();await nav('town');
  for(const key of ['town','party','map','expedition','journal']){
   await nav(key);await fit(key);await snap(key);
  }
  await nav('map');
  const world=content.locator('.br-map.is-world');
  const transit=world.locator('button.is-transit-dot').first();
  assert.equal(await world.locator('button.is-transit-dot span').count(),0);
  assert.equal(await content.locator('.br-map-index button').count(),await world.locator('button.is-major-marker').count());
  assert.equal(Math.round((await transit.locator('i').boundingBox()).width),7);
  if(width===390){
   const tappable=await world.locator('button.is-transit-dot').evaluateAll(nodes=>nodes.findIndex(node=>{
    const r=node.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===node;
   }));
   assert(tappable>=0);
   const point=world.locator('button.is-transit-dot').nth(tappable);
   const name=(await point.getAttribute('aria-label')).split('，')[0];
   await point.tap();
   await content.locator('.br-map-details').getByRole('heading',{name,exact:true}).waitFor();
   await content.getByRole('button',{name:'回到地圖',exact:true}).tap();
   await snap('world-transit-dots');
  }
  await nav('town');
  await content.getByText('初來旅人的集散地',{exact:true}).waitFor();
  await content.locator('.br-local-goods').getByText('木槍',{exact:true}).waitFor();
  await content.getByText('艾索的商店',{exact:true}).waitFor();
  for(const key of ['recruit','shop','heal','learn','quests','bag','tactics']){
   await nav('town');await page.locator('.br-town-tile[data-route="'+key+'"]').tap();await fit(key);
   if(key==='quests'){
    await content.getByRole('heading',{name:'苔橋鎮冒險者工會',exact:true,level:1}).waitFor();
    await content.getByRole('heading',{name:'可接取',exact:true}).waitFor();
    if(width===390){
     await content.getByRole('button',{name:'接取',exact:true}).first().tap();
     await content.getByRole('heading',{name:'進行中',exact:true}).waitFor();
    }
   }
   if(key==='shop'){
    await content.getByRole('button',{name:'出售城庫物品',exact:true}).tap();await fit('sell');
    await content.getByRole('button',{name:'向商人購買',exact:true}).tap();await content.locator('.br-market-price button:enabled').first().tap();
    const input=dialog.locator('input[name=quantity]');await input.fill('2');
    await dialog.getByText(/需支付.*成交後銀幣/).waitFor();
    await snap('shop-dialog');await dialog.getByRole('button',{name:'取消',exact:true}).tap();
   }
   await snap(key);
  }
  await nav('party');
  for(const name of ['裝備','熟練度']){await content.getByRole('button',{name,exact:true}).tap();await fit(name);if(name==='熟練度'){const known=content.locator('.br-known-skills summary');await known.tap();await content.locator('.br-known-skills[open] [data-route=learn]').waitFor();}await snap(name);}
  await page.getByRole('button',{name:'更多',exact:true}).tap();await fit('more');
  await content.locator('[data-route=settings]').tap();await fit('settings');await snap('settings');
  await page.getByRole('button',{name:'更多',exact:true}).tap();
  await content.locator('[data-route=chronicle]').tap();await fit('chronicle');
  await nav('town');await content.locator('[data-plan-open]').first().tap();await fit('plan-destination');
  const mine=content.locator('.br-destination').filter({has:page.getByRole('heading',{name:'邊境廢棄礦坑',exact:true})});
  await mine.getByRole('button',{name:'整備這趟遠征',exact:true}).tap();
  await content.locator('[data-plan-preset=RESOURCE]').tap();await fit('prep');
  const picker=content.locator('[data-depth-picker]');
  const depth=picker.locator('summary');
  const floors=picker.getByRole('group',{name:'探索深度'});
  await depth.tap();
  const b2=await floors.getByRole('button',{name:'B2',exact:true}).elementHandle();
  assert(b2);
  await content.getByText('預計返城',{exact:true}).waitFor();
  if(width===390){
   // Leave the menu open across real clock ticks and the asynchronous estimate.
   await new Promise(resolve=>setTimeout(resolve,3500));
   assert(await b2.evaluate(button=>button.isConnected&&button.closest('details').open));
   await snap('depth-open');
  }
  await floors.getByRole('button',{name:'B2',exact:true}).tap();
  assert.equal(await picker.getAttribute('open'),null);
  await depth.getByText('B2',{exact:true}).waitFor();
  await snap('plan-prep');await content.getByRole('button',{name:'檢視行程與返城',exact:true}).tap();
  await content.getByText('預計返城',{exact:true}).waitFor();
  await content.locator('.br-plan-route-review').getByText('B2',{exact:true}).waitFor();
  await content.getByRole('button',{name:'回到整備設定',exact:true}).tap();
  await depth.getByText('B2',{exact:true}).waitFor();
  await content.getByRole('button',{name:'檢視行程與返城',exact:true}).tap();
  await page.waitForFunction(()=> {
   const f=document.querySelector('.br-plan-footer.is-final'), n=document.querySelector('.br-main-nav');
   return f&&n&&Math.abs(f.getBoundingClientRect().bottom-n.getBoundingClientRect().top)<1;
  },undefined,{timeout:4500});
  await fit('review');await snap('plan-review');
  await nav('town');await fit('navigation remains tappable over review');
  if(width===390){
   await content.locator('[data-plan-open]').first().tap();await content.getByRole('button',{name:'整備這趟遠征',exact:true}).first().tap();
   await content.getByRole('button',{name:'檢視行程與返城',exact:true}).tap();
   await content.getByRole('button',{name:'正式出征',exact:true}).tap();
   await dialog.locator('button[type=submit]').tap();
   await content.getByRole('heading',{name:'何時能回來？',exact:true}).waitFor();
   await fit('active expedition');await snap('expedition-live');
   if(process.env.BR_TEST_CLOCK==='1'){
    const worker=page.workers()[0];assert(worker);
    await worker.evaluate(()=>{const now=Date.now.bind(Date);Date.now=()=>now()+3*60*60*1000;});
    await content.getByRole('heading',{name:'遠征結算',level:1}).waitFor({timeout:90000});
    await fit('settlement');await snap('settlement-test-clock');
   }
  }
  assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);
  await context.close(); console.log(width+'×'+height+' touch: entry, 5 primary, 7 services, shop modal, gear/proficiency, settings/chronicle, 3-step planning and fixed bottom navigation PASS');
 }
} finally {
 await browser?.close();await new Promise(resolve=>server.close(resolve));
}
