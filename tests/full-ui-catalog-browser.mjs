/** Full skill catalog and gear UI acceptance on a clean mobile browser. Run after build. */
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
const dist=path.resolve(process.env.BR_TEST_DIST??'dist');
const screenshots=process.env.BR_SCREENSHOTS??'/tmp/br-complete-ui';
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
 for(const width of [320,390,430]){
  const context=await browser.newContext({viewport:{width,height:800},hasTouch:true,isMobile:true});
  const page=await context.newPage(), errors=[], missing=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/sw.js'))missing.push(r.url());});
  const base='http://127.0.0.1:'+server.address().port+'/';
  const content=page.locator('#br-content');
  const snap=key=>page.screenshot({path:path.join(screenshots,width+'-'+key+'.png'),animations:'disabled'});
  const fit=async label=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' overflow '+label);
  await page.goto(base);await page.getByRole('button',{name:'展開手札',exact:true}).tap();
  await page.getByRole('dialog').locator('button[type=submit]').tap();
  await page.locator('.br-town-tile[data-route=learn]').tap();
  const local=content.locator('[data-skill-mode=local]'),catalog=content.locator('[data-skill-mode=catalog]');
  assert.equal(await local.getAttribute('aria-pressed'),'true');await fit('local');
  assert(await content.locator('.br-skill-entry').count()<=12);
  await snap('local-skills');await catalog.tap();
  const total=()=>content.locator('.br-skill-count').innerText();
  const count=await total();if(process.env.BR_SKILL_MIN)assert(Number.parseInt(count,10)>=Number(process.env.BR_SKILL_MIN),'incomplete intermediate catalog: '+count);
  else assert.equal(Number.parseInt(count,10),186,'final catalog must expose 180 spells and 6 weapon techniques');
  assert.equal(await content.locator('.br-skill-entry').count(),12);
  await content.getByRole('button',{name:'下一頁',exact:true}).tap();
  assert.match(await total(),/第 2／/);
  await content.locator('select[data-skill-filter=source]').selectOption({label:'魔物掉落技能書'});
  assert(await content.locator('.br-skill-entry').count()>0);
  assert(await content.locator('.br-skill-entry').first().innerText().then(s=>s.includes('魔物掉落技能書')));
  await content.locator('.br-skill-entry summary').first().tap();assert.equal(await content.locator('.br-skill-entry[open]').count(),1);
  await fit('book catalog');await snap('book-catalog');
  await content.locator('[data-skill-query]').fill('不存在NotFoundSkill');
  assert.match(await total(),/^0 項/);
  await page.locator('.br-main-nav [data-route=party]').tap();
  await content.getByRole('button',{name:'裝備',exact:true}).tap();
  assert.equal(await content.locator('.br-gear-slots [data-gear-slot]').count(),7);
  const shownQuality=content.locator('.br-gear-slots .br-quality').first();
  assert.match(await shownQuality.innerText(),/普通|魔法|稀有|獨特/);
  if(width===390){
   await page.locator('.br-main-nav [data-route=town]').tap();
   await page.locator('.br-town-tile[data-route=shop]').tap();
   const offer=content.locator('.br-market-item').filter({hasText:/短弓/}).first();
   await offer.getByRole('button',{name:/購買/}).tap();
   await page.getByRole('dialog').locator('button[type=submit]').tap();
   await page.getByRole('dialog').waitFor({state:'hidden'});
   await page.locator('.br-main-nav [data-route=party]').tap();
   await content.getByRole('button',{name:'裝備',exact:true}).tap();
   await content.locator('[data-gear-slot=HAND_MAIN]').tap();
   const compare=content.locator('.br-gear-option').filter({hasText:/短弓/}).first().locator('.br-comparison');
   await compare.locator('summary').tap();
   assert.match(await compare.innerText(),/換下/);
   assert.match(await compare.innerText(),/基礎武器傷害/);
   await snap('actual-purchased-shortbow-comparison');
  }
  await fit('equipment slots');await snap('equipment-slots');
  assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);await context.close();
  console.log(width+'px touch: local mentors, catalog '+count+', pagination, source filter, disclosure, search, and equipment slots PASS');
 }
} finally {
 await browser?.close();await new Promise(resolve=>server.close(resolve));
}
