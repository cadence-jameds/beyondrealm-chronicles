import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '@playwright/test';
const root=path.resolve(process.env.BRC_DIST??'dist');
const shots=path.resolve(process.env.BRC_SHOTS??'/tmp/br-verification-shots');
await mkdir(shots,{recursive:true});
const prefix='/beyondrealm-chronicles/';
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
const report=[];
function server(inject){
 let clock=1767340800000;
 const origin=createServer(async(req,res)=>{
  try{
   const uri=new URL(req.url,'http://127.0.0.1');
   if(!uri.pathname.startsWith(prefix))throw Error('No prefix');
   const sub=decodeURIComponent(uri.pathname.slice(prefix.length))||'index.html';
   if(uri.pathname===prefix+'index.html'){res.writeHead(301,{location:'./'});res.end();return;}
   if(sub==='sw.js'&&inject){res.writeHead(404);res.end();return;}
   const p=path.resolve(root,sub);if(!p.startsWith(root+path.sep))throw Error('Invalid path');
   let bytes=await readFile(p);
   if(inject&&/^assets\/worker-.*\.js$/.test(sub)){
    bytes=Buffer.concat([Buffer.from(`let __testWall=${clock};const __testingClock=new BroadcastChannel('br-test-only-clock');__testingClock.onmessage=e=>{__testWall=e.data};Date.now=()=>__testWall;\n`),bytes]);
   }
   res.writeHead(200,{'content-type':MIME[path.extname(p)]??'application/octet-stream','cache-control':'no-cache'});res.end(bytes);
  }catch{res.writeHead(404);res.end();}
 });
 return {origin,set(t){clock=t;},get now(){return clock;}};
}
const start=async(s)=>{await new Promise(ok=>s.origin.listen(0,'127.0.0.1',ok));return `http://127.0.0.1:${s.origin.address().port}${prefix}`;};
const liveUrl=process.env.BRC_LIVE_URL;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox'],...(liveUrl&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY,bypass:'127.0.0.1,localhost'}}:{})});
const normal=server(false),clocked=server(true);
const localUrl=await start(normal), url=liveUrl??localUrl, testUrl=await start(clocked);
function book(p,route){return p.locator(`[data-route="${route}"]:visible`).first();}
async function cmd(p,name){
 await p.getByRole('button',{name,exact:true}).first().click();
 const d=p.locator('dialog[open]');
 if(await d.count())await d.locator('button[type=submit]').click();
}
async function present(p,name){await p.getByText(name,{exact:false}).first().waitFor({timeout:15000});}
async function snap(p,name){await p.locator('img').evaluateAll(img=>Promise.all(img.filter(x=>x.getBoundingClientRect().top<innerHeight).map(x=>x.decode().catch(()=>{}))));await p.screenshot({path:path.join(shots,name+'.png'),animations:'disabled'});}
try{
 const c=await browser.newContext({viewport:{width:1280,height:720},ignoreHTTPSErrors:!!liveUrl});
 const p=await c.newPage(),remote=[];
 p.on('request',r=>{if(!r.url().startsWith(url)&&!r.url().startsWith('data:'))remote.push(r.url());});
 await p.goto(url);
 const observed=await p.evaluate(async()=>await (await fetch('version.json',{cache:'no-store'})).json());
 const expected=JSON.parse(await readFile(path.join(root,'version.json'),'utf8'));
 assert.deepEqual(observed,expected,'public Pages must match the locally packaged version/commit');
 await present(p,'展開手札');await snap(p,'01-title-desktop');await cmd(p,'展開手札');await present(p,'苔橋鎮');
 await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await snap(p,'02-town-desktop');
 await c.setOffline(true);
 // A new document must use cache; commands still write to local IndexedDB.
 await p.reload({waitUntil:'load'});await cmd(p,'繼續手札');await present(p,'苔橋鎮');
 await book(p,'map').click();await present(p,'旅途地圖');await snap(p,'03-offline-map');
 await book(p,'town').click();await book(p,'recruit').click();await cmd(p,'永久招募');await present(p,'已受聘');
 await book(p,'party').click();await present(p,'雷恩');await snap(p,'04-offline-party');
 assert.deepEqual(remote,[]);
 report.push({id:'BR-PWA-DESKTOP',status:'PASS',app:'unmodified production',details:'Complete precache; setOffline; reload/continue, navigate, recruit and see committed roster while disconnected; no outside requests'});
 await c.close();
 const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,ignoreHTTPSErrors:!!liveUrl});
 const m=await mobile.newPage();await m.goto(url);await cmd(m,'展開手札');await present(m,'苔橋鎮');await snap(m,'05-mobile-town');
 await m.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await mobile.setOffline(true);await m.reload({waitUntil:'load'});await cmd(m,'繼續手札');
 await book(m,'map').tap();await present(m,'旅途地圖');
 assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth),390);
 await snap(m,'06-mobile-offline-map');await mobile.close();
 report.push({id:'BR-PWA-MOBILE-EMULATION',status:'PASS',app:'unmodified production',details:'Chromium mobile viewport 390×844 touch; offline re-open and tap; not Android device'});
 const test=await browser.newContext({viewport:{width:1440,height:990},serviceWorkers:'block'});
 const e=await test.newPage();const errors=[];
 e.on('pageerror',x=>errors.push(String(x)));await e.goto(testUrl);await cmd(e,'展開手札');await present(e,'苔橋鎮');
 await book(e,'town').click();await book(e,'recruit').click();await cmd(e,'永久招募');await present(e,'已受聘');
 await book(e,'town').click();
 await e.locator('button[data-plan-open]').first().click();
 await cmd(e,'整備這趟遠征');
 await cmd(e,'檢視行程與返城');await present(e,'預計返城');
 await cmd(e,'正式出征');await present(e,'離開城鎮');
 const setClock=async(ms)=>{clocked.set(ms);await e.evaluate(t=>{const channel=new BroadcastChannel('br-test-only-clock');channel.postMessage(t);channel.close();},ms);};
 const original=clocked.now;
 await setClock(original+6*60_000);
 await e.getByText('何時能回來？',{exact:true}).waitFor();await snap(e,'07-expedition-before-reopen');
 // Browser reload from same profile, worker starts with later injected authoritatively observed wall clock.
 clocked.set(original+3*3600_000);
 await e.reload({waitUntil:'load'});await cmd(e,'繼續手札');
 await present(e,'返城結算');await present(e,'實際返城');await snap(e,'08-settlement');
 await book(e,'journal').click();await present(e,'最近完成的遠征');
 const battleFilter=e.getByLabel('篩選日誌');await battleFilter.selectOption('battle');
 const details=e.locator('details[data-log-id]').first();await details.waitFor();await details.locator('summary').click();
 await snap(e,'09-battle-journal');
 assert.equal(await e.locator('[data-archive]').count(),1);
 assert.deepEqual(errors,[]);
 await test.close();
 report.push({id:'BR-WORKER-REAL-CYCLE',status:'PASS',app:'production bundle, isolated Worker clock injection only',details:'Actual buttons, hire, departure, close document/reopen with elapsed; real encounters and physical return, IDB settlement and battle reports; no state mutation fixture'});
}catch(e){
 report.push({id:'BR-BROWSER',status:'FAIL',error:String(e)});process.exitCode=1;
}finally{
 const build=JSON.parse(await readFile(path.join(root,'version.json'),'utf8'));
 const evidence={commit:build.commit,version:build.version,platform:process.platform,browser:browser.version(),results:report};
 console.log(JSON.stringify(evidence,null,2));await writeFile(path.join(shots,'browser-results.json'),JSON.stringify(evidence,null,2));
 await browser.close();normal.origin.close();clocked.origin.close();
}
