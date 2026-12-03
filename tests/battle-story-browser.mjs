/** Browser follows committed simulated time using a test-only wall clock and fresh fixed seed. Never writes save rows. */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const dist=path.resolve(process.env.BR_TEST_DIST??'dist'),out=path.resolve(process.env.BR_SCREENSHOTS??'/tmp/br-battle-story');
await mkdir(out,{recursive:true});
const mime={html:'text/html',js:'application/javascript',css:'text/css',webp:'image/webp',svg:'image/svg+xml',json:'application/json'};
const server=createServer(async(req,res)=>{try{
 const f=path.resolve(dist,'.'+new URL(req.url,'http://127.0.0.1').pathname);assert(f===dist||f.startsWith(dist+path.sep));
 const p=f===dist?path.join(dist,'index.html'):f,data=await readFile(p);res.writeHead(200,{'content-type':mime[p.split('.').at(-1)]??'application/octet-stream'});res.end(data);
}catch{res.writeHead(404);res.end();}});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),p=await c.newPage();
p.setDefaultTimeout(18000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
const nav=n=>p.locator('.br-main-nav [data-route="'+n+'"]').click();
const btn=(n)=>p.getByRole('button',{name:n,exact:true});
const confirm=()=>p.getByRole('dialog').locator('button[type=submit]').click();
const shot=n=>p.screenshot({path:path.join(out,n+'.png')});
const state=()=>p.evaluate(()=>new Promise((resolve,reject)=>{
 const op=indexedDB.open('isekai-beyondrealm-prototype-v1');op.onerror=()=>reject(op.error);op.onsuccess=()=>{
  const db=op.result,tx=db.transaction(['manifest','pendingEvents','activeExpedition'],'readonly');
  const m=tx.objectStore('manifest').getAll(),ev=tx.objectStore('pendingEvents').getAll(),a=tx.objectStore('activeExpedition').getAll();
  tx.oncomplete=()=>{db.close();resolve({cursor:m.result[0].data.simCursorMs,ready:ev.result.map(x=>x.data.value.dueSimMs),active:a.result.some(x=>x.recordKind==='prototype-battle')});};
 };
}));
const waitCursor=async n=>{for(let i=0;i<56;i++){if((await state()).cursor>=n)return;await p.waitForTimeout(100);}throw Error('clock did not catch up to '+n);};
const wall=1767340800000;
let clock=0;
const advance=async ms=>{
 clock=Math.max(clock,ms);
 await p.workers()[0].evaluate(n=>{globalThis.__qaWall=n;},wall+clock);
 await waitCursor(clock);
};
try{
 await p.goto('http://127.0.0.1:'+server.address().port+'/');await btn('展開手札').waitFor();
 await p.workers()[0].evaluate(t=>{
  globalThis.__qaWall=t;Date.now=()=>globalThis.__qaWall;
  const native=crypto.getRandomValues.bind(crypto);let first=true;
  crypto.getRandomValues=(a)=>{if(first&&a instanceof Uint8Array&&a.length===32){first=false;return a.fill(0x54);}return native(a);};
 },wall);
 await btn('展開手札').click();await confirm();await p.getByRole('heading',{name:'苔橋鎮',exact:true}).waitFor();
 await p.locator('.br-town-tile[data-route="recruit"]').click();
 await p.locator('.br-card').filter({has:p.getByRole('heading',{name:'琳',exact:true})}).getByRole('button',{name:'永久招募',exact:true}).click();await confirm();
 await p.getByText('已受聘',{exact:true}).first().waitFor();
 await nav('town');await p.locator('.br-town-tile[data-route="tactics"]').click();
 await p.locator('.br-card').filter({has:p.getByRole('heading',{name:'琳',exact:true})}).getByRole('button',{name:'設定 泉之祈禱',exact:true}).click();
 await p.getByRole('dialog').locator('input[name="threshold"]').fill('99');await confirm();
 await nav('map');
 await p.locator('.br-map-point').filter({hasText:'礦坑'}).first().click();
 await p.locator('.br-map-details').getByRole('button',{name:'規劃遠征',exact:true}).click();
 await p.locator('select[name="depth"]').selectOption('3');
 await btn('檢視行程與返城').click();await p.getByText('預計返城',{exact:true}).waitFor();
 await btn('正式出征').click();await confirm();await p.getByText('何時能回來？',{exact:true}).waitFor();
 let sawActive=false;
 for(let i=0;i<28;i++){
  const s=await state();const due=Math.min(...s.ready);
  assert(Number.isFinite(due));await advance(due);
  if((await state()).active){sawActive=true;break;}
 }
 assert(sawActive,'no real active combat found by committed event state');
 await nav('journal');await p.locator('.br-story-card.is-active').first().waitFor();
 assert.equal(await p.locator('.br-story-card.is-active').getByText('交戰中',{exact:true}).count(),1);
 for(let i=0;i<5;i++){
  const s=await state();if(!s.active)break;await advance(Math.min(...s.ready));
  if(await p.locator('.br-story-card.is-active .br-beat-flow li').count())break;
 }
 const live=p.locator('.br-story-card.is-active').first();
 await live.locator('.br-recap-title').scrollIntoViewIfNeeded();await shot('01-live-390');
 await advance(110*60*1000);
 await p.getByRole('heading',{name:'遠征結算',exact:true}).waitFor();await nav('journal');
 await p.getByLabel('篩選日誌').selectOption('battle');
 const result=p.locator('.br-story-card:not(.is-active)').first();
 await result.waitFor();await result.locator('.br-recap-title').scrollIntoViewIfNeeded();await shot('02-result-390');
 let all=p.locator('.br-story-card:not(.is-active)');let healCard;
 for(let i=0;i<await all.count();i++){
  const card=all.nth(i);if((await card.textContent()).includes('回復')&&(await card.textContent()).includes('泉之祈禱')){healCard=card;break;}
 }
 assert(healCard,'no actual healing in the recorded expedition');
 const details=healCard.locator(':scope > details');await details.locator(':scope > summary').click();
 const healing=details.locator('.br-beat.is-heal').first();await healing.scrollIntoViewIfNeeded();
 const line=await healing.locator('p').innerText();
 assert.match(line,/琳施放「泉之祈禱」，為.+回復 \d+ 點生命/);
 assert(await details.locator('.br-beat').count()>=5);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 await shot('03-real-healing-390');
 await p.setViewportSize({width:1280,height:720});
 await healing.waitFor();
 await healing.evaluate(el=>el.scrollIntoView({block:'center'}));
 await shot('04-step-timeline-1280');
 assert.deepEqual(errors,[]);
 const report={status:'PASS',committedBattleWhileActive:true,healingLine:line,fullRows:await details.locator('.br-beat').count(),testOnlyClockAndSeed:true};
 await writeFile(path.join(out,'story-browser-results.json'),JSON.stringify(report,null,2)+'\n');console.log(report);
}catch(e){console.error(await p.locator('body').innerText());await shot('failure');throw e;}finally{await b.close();server.close();}
