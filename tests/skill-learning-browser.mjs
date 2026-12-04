/** Mobile touch path for real-time teacher training followed by a deterministic isolated combat test. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const dist=path.resolve(process.env.BR_TEST_DIST??'dist'),out=path.resolve(process.env.BR_SCREENSHOTS??'/tmp/br-skill-browser');
await mkdir(out,{recursive:true});
const mime={html:'text/html',js:'application/javascript',css:'text/css',webp:'image/webp',svg:'image/svg+xml',json:'application/json'};
const server=createServer(async(req,res)=>{try{
 const f=path.resolve(dist,'.'+new URL(req.url,'http://127.0.0.1').pathname);assert(f===dist||f.startsWith(dist+path.sep));
 const p=f===dist?path.join(dist,'index.html'):f,data=await readFile(p);res.writeHead(200,{'content-type':mime[p.split('.').at(-1)]??'application/octet-stream'});res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
const c=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true}),p=await c.newPage();
p.setDefaultTimeout(18000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
const nav=n=>p.locator('.br-main-nav [data-route="'+n+'"]').tap();
const label=n=>p.getByRole('button',{name:n,exact:true});
const card=n=>p.locator('.br-card').filter({has:p.getByRole('heading',{name:n,exact:true})}).first();
const confirm=()=>p.getByRole('dialog').locator('button[type=submit]').tap();
const shot=n=>p.screenshot({path:path.join(out,n+'.png')});
try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await label('展開手札').waitFor();
 // Only RNG is fixed for reproducibility, not the clock in the learning portion.
 await p.workers()[0].evaluate(()=>{
  const native=crypto.getRandomValues.bind(crypto);let first=true;
  crypto.getRandomValues=(a)=>{if(first&&a instanceof Uint8Array&&a.length===32){first=false;return a.fill(0x54);}return native(a);};
 });
 await label('展開手札').tap();await confirm();
 await p.locator('.br-town-tile[data-route="learn"]').tap();
 const creek=card('水澗矢');await creek.evaluate(el=>el.scrollIntoView({block:'center'}));
 await p.waitForFunction(()=>[...document.querySelectorAll('.view-learn img')].some(i=>i.src.endsWith('/creek-jet.webp')&&i.complete&&i.naturalWidth===256));
 await shot('01-水澗矢研習');
 await creek.getByRole('button',{name:'由 林舟 研習'}).tap();const start=Date.now();await confirm();
 await creek.getByText('人物正在接受城鎮服務',{exact:true}).waitFor();
 await nav('town');await p.getByText('林舟・技能研習',{exact:true}).waitFor();
 await p.getByText('林舟・技能研習',{exact:true}).waitFor({state:'hidden',timeout:46000});
 const learnedElapsed=Date.now()-start;assert(learnedElapsed>=34500&&learnedElapsed<=46000);
 await nav('party');await label('熟練度').tap();
 await p.locator('.br-known-skills summary').tap();await card('水澗矢').waitFor();
 await shot('02-水澗矢已習得');
 await nav('town');await p.locator('.br-town-tile[data-route="tactics"]').tap();
 await label('設定 水澗矢').tap();await confirm();
 await nav('map');await p.locator('.br-map-point').filter({hasText:'礦坑'}).first().tap();
 await p.locator('.br-map-details').getByRole('button',{name:'規劃遠征',exact:true}).tap();
 await p.locator('select[name="depth"]').selectOption('3');
 await label('檢視行程與返城').tap();await p.getByText('預計返城',{exact:true}).waitFor();
 await label('正式出征').tap();await confirm();await p.getByText('何時能回來？',{exact:true}).waitFor();
 // Isolated test only: use the same production Worker for combat, admitting the later time once.
 await p.workers()[0].evaluate(()=>{const t=Date.now();Date.now=()=>t+3*60*60*1000;});
 await p.getByRole('heading',{name:'遠征結算',exact:true}).waitFor({timeout:90000});
 await nav('journal');
 await p.getByLabel('篩選日誌').selectOption('battle');
 const story=p.locator('.br-story-card').filter({hasText:'水澗矢'}).first();
 await story.waitFor();
 await story.locator(':scope > details > summary').tap();
 const hit=story.locator('.br-beat').filter({hasText:/水澗矢.*造成 [1-9][0-9]* 點傷害/}).first();
 await hit.waitFor();await hit.evaluate(el=>el.scrollIntoView({block:'center'}));await shot('03-水澗矢實戰');
 assert.deepEqual(errors,[]);
 const result={learnedElapsedMs:learnedElapsed,realClockForLearning:true,combatClockIsolated:true,hit:await hit.innerText()};
 await writeFile(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(result);
}catch(e){console.error((await p.locator('body').innerText()).slice(-5500));await shot('failure');throw e;}finally{await b.close();server.close();}
