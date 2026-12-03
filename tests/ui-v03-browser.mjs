/** Local v0.3 phone acceptance; no save fixtures, input injection or external network. Run npm run build first. */
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
const dist=path.resolve(process.env.BR_TEST_DIST??'dist');
const screenshots=process.env.BR_SCREENSHOTS??'/tmp/br-v03-mobile';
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
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const failures=[];
 page.on('pageerror',e=>failures.push(String(e)));
 const snap=name=>page.screenshot({path:path.join(screenshots,name+'.png')});
 const nav=key=>page.locator('.br-main-nav [data-route="'+key+'"]').click();
 const dialog=page.getByRole('dialog');
 const accept=()=>dialog.locator('button[type=submit]').click();
 const fit=async label=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label);
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.getByRole('button',{name:'展開手札',exact:true}).click();await accept();
 await page.locator('.br-town-tile[data-route=shop]').click();
 const silver=()=>page.locator('.br-market-head strong').innerText();
 const initial=await silver();
 await page.locator('.br-market-price button:enabled').first().click();
 await dialog.locator('input[name=quantity]').fill('2');
 await dialog.getByText(/需支付.*成交後銀幣/).waitFor();
 await snap('01-buy-2-confirm');
 await accept();
 await page.waitForFunction(old=>document.querySelector('.br-market-head strong')?.textContent!==old,initial);
 const next=await silver();
 assert(Number(initial.replaceAll(',',''))>Number(next.replaceAll(',','')));
 await page.getByRole('button',{name:'出售城庫物品',exact:true}).click();
 await page.locator('.br-market-price button:enabled').first().click();
 await dialog.getByText(/可收取.*成交後銀幣/).waitFor();await snap('02-sell-confirm');await accept();
 await page.waitForFunction(old=>document.querySelector('.br-market-head strong')?.textContent!==old,next);
 assert(Number(next.replaceAll(',',''))<Number((await silver()).replaceAll(',','')));
 await fit('market overflow');
 await nav('party');
 assert.equal(await page.getByText('已出售城庫物品',{exact:true}).count(),0,'old sale must not cover gear page');
 await page.getByRole('button',{name:'裝備',exact:true}).click();
 assert(await page.locator('[data-gear-slot]').count()>=3);
 await page.locator('[data-gear-slot]:has-text("未裝備")').first().click();
 await page.getByText('此部位尚未裝備。',{exact:true}).waitFor();
 await fit('gear overflow');await snap('03-empty-equipment-slot');
 await page.getByRole('button',{name:'熟練度',exact:true}).click();
 assert(await page.locator('.br-proficiency li').count()>=10);
 await page.locator('.br-proficiency li').filter({hasText:/Lv\.0/}).first().waitFor();
 await fit('proficiencies overflow');await snap('04-zero-proficiencies');
 await nav('town');await page.locator('[data-plan-open]').first().click();
 await page.getByRole('button',{name:'整備這趟遠征',exact:true}).first().click();
 await page.locator('[data-plan-preset=RESOURCE]').click();
 assert.equal(await page.locator('[data-plan-preset=RESOURCE]').getAttribute('aria-pressed'),'true');
 const review=page.getByRole('button',{name:'檢視行程與返城',exact:true});
 const box=await review.boundingBox();assert(box&&box.y>=0&&box.y+box.height<=844,'review beneath mobile fold');
 await fit('plan overflow');await snap('05-plan-first-screen');
 await review.click();
 await page.getByText('採集',{exact:true}).waitFor();
 if(process.env.BR_ISOLATED_CLOCK==='1'){
  // The dedicated new test origin can skip wall time, but uses actual simulation and save/settlement paths.
  const launch=page.getByRole('button',{name:'正式出征',exact:true});
  await page.waitForFunction(()=>!document.querySelector('[data-ui=launch]')?.disabled);
  await launch.click();await accept();
  await page.getByRole('heading',{name:'何時能回來？',exact:true}).waitFor();
  const worker=page.workers()[0];assert(worker);
  await worker.evaluate(()=>{const original=Date.now.bind(Date);Date.now=()=>original()+3*60*60*1000;});
  await page.getByRole('heading',{name:'遠征結算',level:1}).waitFor({timeout:90000});
  await nav('journal');
  const recap=page.locator('.has-recap').first();
  await recap.waitFor();
  assert.match(await recap.locator('.br-recap-title strong').innerText(),/^遭遇 .+/);
  assert.match(await recap.locator('.br-recap-outcome').innerText(),/獲勝|撤退|獲救返城/);
  await recap.getByText(/逐步戰報/).first().click();
  assert(await recap.locator('.br-recap-steps > li').count()>0);
  await fit('battle recap overflow');await snap('06-completed-battle-test-clock');
 }
 assert.deepEqual(failures,[]);
 console.log('v0.3 phone acceptance passed: commerce quantity/changing silver, empty equipment slot, Lv.0 proficiency, planner preset and review before scroll');
}finally{
 await browser?.close();await new Promise(resolve=>server.close(resolve));
}
