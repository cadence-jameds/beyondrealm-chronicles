/** Real touch-browser rendering and same-origin PWA relaunch; run after npm run build. */
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import {chromium} from 'playwright';

const prefix='/beyondrealm-chronicles/',dist=path.resolve(process.env.BR_TEST_DIST??'dist'),out=process.env.BR_SCREENSHOTS??'/tmp/br-item-art';
const type={'.html':'text/html','.js':'application/javascript','.css':'text/css','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json'};
await mkdir(out,{recursive:true});
const server=createServer(async(req,res)=>{
 try{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  assert(pathname.startsWith(prefix));
  const file=path.resolve(dist,pathname.slice(prefix.length)||'index.html');
  assert(file.startsWith(dist+path.sep));
  res.setHeader('Content-Type',type[path.extname(file)]??'application/octet-stream');
  res.end(await readFile(file));
 }catch{res.writeHead(404);res.end('not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=process.env.BRC_LIVE_URL??('http://127.0.0.1:'+server.address().port+prefix);
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox',...(process.env.BRC_LIVE_URL?['--ignore-certificate-errors']:[])]});
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 const page=await context.newPage();
 const failures=[];
 page.on('pageerror',e=>failures.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&r.url().includes('/art/items/'))failures.push(r.url());});
 const icon=async(selector,asset)=>{
  await page.waitForFunction(([sel,filename])=>[...document.querySelectorAll(sel)].some(i=>i instanceof HTMLImageElement&&i.complete&&i.naturalWidth>0&&i.currentSrc.endsWith('/'+filename+'.webp')&&i.getBoundingClientRect().width>=38),[selector,asset]);
 };
 const fit=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
 const nav=key=>page.locator('.br-main-nav [data-route="'+key+'"]').click();
 const snap=name=>page.locator('main').screenshot({path:path.join(out,name+'.png'),animations:'disabled'});
 const accept=()=>page.getByRole('dialog').locator('button[type=submit]').click();
 const bag=async()=>{
  await nav('town');await page.locator('.br-town-tile[data-route=bag]').click();
  await icon('.br-bag-worn img','plain-sword');await icon('[data-service-list] img','ration');await icon('[data-service-list] img','bandage');
  assert(await fit());
 };
 await page.goto(url);
 await page.getByRole('button',{name:'展開手札',exact:true}).click();await accept();
 await page.locator('.br-town-tile[data-route=shop]').click();
 await icon('.br-market-item img','wood-spear');await icon('.br-market-item img','potion');
 await page.getByRole('button',{name:'購買 木槍',exact:true}).click();await accept();
 await bag();await icon('[data-service-list] img','wood-spear');await snap('01-裝備物資');
 await page.getByRole('button',{name:'角色裝備欄',exact:true}).click();
 await icon('[data-gear-slot] img','plain-sword');
 await icon('.br-gear-detail img','wood-spear');assert(await fit());await snap('02-角色裝備欄');
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await context.setOffline(true);
 await page.reload();
 await page.getByRole('button',{name:'繼續手札',exact:true}).click();
 await bag();await icon('[data-service-list] img','wood-spear');
 await snap('03-斷網重開');
 assert.deepEqual(failures,[]);
 console.log('390 px touch: shop, equipped gear, city supplies, newly purchased gear, replacement art, offline restart all passed');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
