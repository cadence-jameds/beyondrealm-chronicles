/** Two real player flows through UI, isolated wall-clock input only. No fixture save mutation. */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const mime={html:'text/html',js:'application/javascript',css:'text/css',webp:'image/webp',svg:'image/svg+xml',json:'application/json',png:'image/png',webmanifest:'application/manifest+json'};
const dist=path.resolve(process.env.BR_TEST_DIST??'dist'), output=path.resolve(process.env.BR_SCREENSHOTS??'/tmp/br03-two-trips');
await mkdir(output,{recursive:true});
const srv=createServer(async (q,r)=>{try{
 const f=path.resolve(dist,'.'+new URL(q.url??'/','http://127.0.0.1').pathname);
 assert(f===dist||f.startsWith(dist+path.sep));const file=f===dist?path.join(dist,'index.html'):f;
 const bytes=await readFile(file);r.writeHead(200,{'content-type':mime[file.split('.').at(-1)]??'application/octet-stream'});r.end(bytes);
}catch{r.writeHead(404);r.end();}});
await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));
const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']});
const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),p=await c.newPage();p.setDefaultTimeout(23000);
const errors=[],bad=[];
p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)bad.push([r.status(),r.url()]);});
const head=n=>p.getByRole('heading',{name:n,level:1,exact:true}),btn=n=>p.getByRole('button',{name:n,exact:true});
const nav=n=>p.locator('.br-main-nav [data-route="'+n+'"]').first().click();
const tile=n=>p.locator('.br-town-tile[data-route="'+n+'"]').click();
const dialog=()=>p.getByRole('dialog').locator('button[type=submit]').click();
const shot=n=>p.screenshot({path:path.join(output,n+'.png')});
const point=n=>p.locator('.br-map-point').filter({hasText:n}).click();
const detail=n=>p.locator('.br-map-details').getByRole('button',{name:n,exact:true});
const settle=p.locator('.br-settlement');
let base;
const at=async m=>{base+=m*60000;await p.workers()[0].evaluate(n=>Date.now=()=>n,base);};
const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile X overflow');
const plan=async ()=>{
 if(await btn('整備這趟遠征').count())await btn('整備這趟遠征').first().click();
 await btn('檢視行程與返城').click();await p.getByText('預計返城',{exact:true}).waitFor();await fit();
 await btn('正式出征').click();await dialog();await p.getByText('何時能回來？',{exact:true}).waitFor();
};
const home=async()=>{await at(100);await head('遠征結算').waitFor();await fit();};
try {
 await p.goto('http://127.0.0.1:'+srv.address().port+'/');await btn('展開手札').click();await dialog();await head('苔橋鎮').waitFor();base=await p.workers()[0].evaluate(()=>Date.now()+3000);
 await tile('shop');await p.getByRole('searchbox',{name:'找商品'}).fill('柳編盾');await btn('購買 柳編盾').click();await dialog();
 await p.waitForFunction(()=>document.querySelector('.br-market-head strong')?.textContent==='140');
 await nav('party');await btn('裝備').click();await p.locator('[data-gear-slot="HAND_OFF"]').click();await btn('換上這件').click();await dialog();
 await p.locator('[data-gear-slot="HAND_OFF"]').getByText('柳編盾',{exact:true}).waitFor();await shot('01-starting-shield');
 await nav('town');await tile('recruit');
 await p.locator('.br-card').filter({has:p.getByRole('heading',{name:'米拉',exact:true})}).getByRole('button',{name:'永久招募',exact:true}).click();await dialog();
 await p.getByText('已受聘',{exact:true}).first().waitFor();
 await nav('map');await point('曬穗原野');await detail('規劃遠征').click();await plan();await home();
 assert.match(await settle.innerText(),/曬穗藥草/);await shot('02-meadow-turn-1-return');
 await nav('journal');await p.getByText(/遭遇.*×\d/).first().waitFor();
 await p.locator('details[data-log-id]').filter({hasText:/行動|步驟/}).first().scrollIntoViewIfNeeded();
 await shot('03-actual-meadow-battle');
 await nav('map');await point('琥珀磨坊鎮');await detail('步行前往 琥珀磨坊鎮').click();await dialog();
 await p.getByText('城鎮間旅行',{exact:true}).first().waitFor();await at(40);await head('琥珀磨坊鎮').waitFor();await shot('04-ambermill-town');
 await nav('map');await point('金蘋果園');await detail('規劃遠征').click();await plan();await home();
 const last=await settle.innerText();assert.match(last,/琥珀蘋果/);await shot('05-orchard-turn-2-return');
 await nav('town');await tile('bag');await p.getByText('琥珀蘋果',{exact:true}).first().waitFor();await fit();
 await shot('06-owned-orchard-loot');
 assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);
 const report={status:'PASS',viewport:[390,844],first:'曬穗原野',nextTown:'琥珀磨坊鎮',second:'金蘋果園',isolatedClockOnly:true};
 await writeFile(path.join(output,'two-trips.json'),JSON.stringify(report,null,2)+'\n');console.log(report);
}catch(e){console.error(await p.locator('body').innerText());await shot('failure');throw e;}finally{await b.close();srv.close();}
