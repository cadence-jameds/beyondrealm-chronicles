/**
 * Actual delivered v0.1–v0.3 production Worker and browser IDB compatibility exercise.
 * BRC_OLD_DIST: extracted delivered v0.1 ZIP's game directory.
 * BRC_NEXT_DIST: optional v0.2 production dist.
 * BRC_LEGACY_FIXTURES: output directory; all writes here are QA-only.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '@playwright/test';
const OUT=path.resolve(process.env.BRC_LEGACY_FIXTURES??'/tmp/br-legacy-evidence');
const OLD=path.resolve(process.env.BRC_OLD_DIST??'/tmp/br-delivered-v01/Beyondrealm_Chronicles/game');
const NEXT=process.env.BRC_NEXT_DIST?path.resolve(process.env.BRC_NEXT_DIST):null;
const baselines={
 '0.1.0-prototype':{commit:'116270f007fb0733ec89f2917c6701e31e46e5ec',worker:'7dacb5c3a49423105e4347dc4beec9cb538b8dd8369cdfed982585e9dfe3a838',schema:'record-v1-prototype',label:'v0.1'},
 '0.2.0-prototype':{commit:'3cb7fd045708d3c8ae2540cebf3f52cee2404c91',worker:'25df03e9620f1fd6994061615d87b9cd408d8193f88f7ad4324df7044c8ffbe6',schema:'record-v2-prototype',label:'v0.2'},
 '0.3.0-prototype':{commit:'df9e4859cfdd83acf09c4290a00f64b2981ed233',worker:'27418d7b3a1febb4246c70177041ce129e55eb6d95566016d4da6ee5c676364a',schema:'record-v2-prototype',label:'v0.3'},
};
const WALL=1767340800000, FINAL_AT=WALL+8*3600000;
const PROFILE='isekai-beyondrealm-prototype-v1', SLOT='slot-01';
const sha=(bytes)=>createHash('sha256').update(bytes).digest('hex');
const BASE=new URL('http://127.0.0.1');
const builds=await Promise.all([OLD,NEXT].filter(Boolean).map(async(root)=>{
  const names=await readdir(path.join(root,'assets'));
  const workers=names.filter(x=>/^worker-.+\.js$/.test(x));
  assert.equal(workers.length,1);
  return {root, worker:'assets/'+workers[0], version:JSON.parse(await readFile(path.join(root,'version.json'),'utf8')),digest:sha(await readFile(path.join(root,'assets',workers[0])))};
}));
const [old,next]=builds;
const spec=baselines[old.version.version];
assert.ok(spec,'Only exact publicly delivered source bundles are permitted compatibility baselines');
assert.equal(old.version.commit,spec.commit);
assert.equal(old.digest,spec.worker,'Unrecognized legacy Worker bytes');
let build=old, serverClock=WALL;
const http=createServer(async(req,res)=>{
  try {
    const rel=new URL(req.url,BASE).pathname.slice(1);
    if(rel==='qa'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end('<!doctype html><title>Isolated production Worker compatibility QA</title>');return;}
    const local=path.resolve(build.root,rel);
    if(!local.startsWith(build.root+path.sep))throw Error('invalid path');
    let bytes=await readFile(local);
    if(rel===build.worker){
      // Sole instrument: provide deterministic wall observations in this isolated
      // test page; no edits to reducer, storage, RNG, command or scene code.
      const prefix=`let __qaWall=${serverClock};const __qaClock=new BroadcastChannel('br-old-save-test-wall');__qaClock.onmessage=e=>{__qaWall=e.data;self.postMessage({qaClockAck:e.data});};Date.now=()=>__qaWall;self.addEventListener('unhandledrejection',e=>self.postMessage({qaWorkerError:String(e.reason?.stack??e.reason)}));\n`;
      bytes=Buffer.concat([Buffer.from(prefix),bytes]);
    }
    res.writeHead(200,{'content-type':rel.endsWith('.js')?'text/javascript; charset=utf-8':'application/octet-stream','cache-control':'no-store'});
    res.end(bytes);
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${http.address().port}/qa`;
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const logs=[];
try {
 const ctx=await browser.newContext({serviceWorkers:'block'});
 const p=await ctx.newPage();
 const makeWorker=async(page,b,t)=>{
   build=b;serverClock=t;
   await page.goto(url); // Restarts worker, same origin retains IDB.
   await page.evaluate(workerPath=>{
      const w=new Worker('/'+workerPath,{type:'module'});
      let seq=0,ack,workerError;
      const pending=new Map();
      w.onerror=e=>{
        workerError=Error(e.message||'Bundle loading error: '+workerPath);
        for(const slot of pending.values()){clearTimeout(slot.timer);slot.reject(workerError);}
        pending.clear();
      };
      w.onmessage=e=>{
        const msg=e.data;
        if(msg.qaWorkerError!==undefined){
          workerError=Error(msg.qaWorkerError);
          for(const slot of pending.values()){clearTimeout(slot.timer);slot.reject(workerError);}
          pending.clear();return;
        }
        if(msg.qaClockAck!==undefined){ack?.(msg.qaClockAck);return;}
        if(!msg.id)return;
        const slot=pending.get(msg.id);if(!slot)return;pending.delete(msg.id);clearTimeout(slot.timer);
        if(msg.error)slot.reject(Error(msg.error));else slot.resolve(msg.result);
      };
      const request=(op,fields={})=>new Promise((resolve,reject)=>{
        if(workerError){reject(workerError);return;}
        const id=++seq,timer=setTimeout(()=>reject(Error('worker timeout '+op)),15000);
        pending.set(id,{resolve,reject,timer});w.postMessage({op,id,...fields});
      });
      const clock=(t)=>new Promise((resolve,reject)=>{
        const channel=new BroadcastChannel('br-old-save-test-wall');
        const timer=setTimeout(()=>{channel.close();reject(Error('clock ack timeout'));},4000);
        ack=(value)=>{if(value!==t)return;clearTimeout(timer);channel.close();ack=undefined;resolve();};
        channel.postMessage(t);
      });
      window.probe={request,clock,kill:()=>w.terminate()};
   },b.worker);
   await call(page,'boot');
 };
 const call=(page,op,fields={})=>page.evaluate(({op,fields})=>window.probe.request(op,fields),{op,fields});
 const cmd=(page,type,args={},id=type)=>call(page,'command',{intent:{intentId:'qa:'+id,type,args}});
 const tick=async(page,t)=>{
   await page.evaluate(t=>window.probe.clock(t),t);
   await call(page,'tick');
 };
 const read=(page,profile=PROFILE)=>page.evaluate(name=>new Promise((ok,no)=>{
   const r=indexedDB.open(name);r.onerror=()=>no(r.error);
   r.onupgradeneeded=()=>r.transaction.abort();
   r.onsuccess=()=>{
     const db=r.result,names=Array.from(db.objectStoreNames),tx=db.transaction(names,'readonly'),state={};
     tx.oncomplete=()=>{db.close();ok(state);};tx.onabort=()=>{db.close();no(tx.error);};
     for(const n of names){const q=tx.objectStore(n).getAll();q.onsuccess=()=>state[n]=q.result;}
   };
 }),profile);
 const authority=(raw)=>raw.manifest[0].data;
 const active=(raw)=>raw.activeExpedition.find(r=>r.recordKind==='prototype-expedition')?.data.value;
 const battle=(raw)=>raw.activeExpedition.find(r=>r.recordKind==='prototype-battle')?.data.value;
 const rr=(raw,kind)=>raw.receipts.filter(r=>r.recordKind===kind);
 const finish=async(page,t)=>{
   await tick(page,t);
   for(let i=0;i<200;i++){
     const s=await read(page),m=authority(s);
     if(m.simCursorMs===t-WALL&&!m.openTimestamp)return s;
     await new Promise(r=>setTimeout(r,30));
   }
   throw Error('advance did not close to requested endpoint');
 };
 const exp=async(page)=>Buffer.from(await page.evaluate(async()=>Array.from((await window.probe.request('export')).bytes)));
 const waitGood=async(promise)=>{const x=await promise;assert.equal(x?.status,'committed',JSON.stringify(x));};
 await makeWorker(p,old,WALL);
 await waitGood(cmd(p,'new-game'));
 await waitGood(cmd(p,'recruit',{offer:'recruit.ren'}));
 await waitGood(cmd(p,'depart',{...(spec.label!=='v0.1'?{region:'mine'}:{}),depth:'2',route:'LEFT',purpose:'EXPLORE',policy:'STANDARD',cargo:'KEEP_ALL_IF_FITS',rations:4,bandages:1,potions:0,tools:0,shortcut:false}));
 let traveling=await read(p);
 assert.ok(active(traveling));
 if(!active(traveling).currentEdgeId){
   traveling=await finish(p,WALL+Math.min(...traveling.pendingEvents.map(r=>r.data.value.dueSimMs)));
 }
 assert.ok(active(traveling)?.currentEdgeId,'Expected real in-flight road edge prior to backup');
 const travelingBackup=await exp(p);
 const travelingWall=WALL+authority(traveling).simCursorMs;
 let combat=traveling;
 for(let hop=0;hop<300&&!battle(combat);hop++){
   const times=combat.pendingEvents.map(r=>r.data.value.dueSimMs);
   assert.ok(times.length,'Normal old expedition did not encounter an enemy');
   combat=await finish(p,WALL+Math.min(...times));
 }
 assert.equal(battle(combat)?.status,'ACTIVE');
 assert.ok(combat.rngStreams.length&&combat.pendingEvents.length,'Mid-combat backup has no RNG/due event');
 const combatWall=WALL+authority(combat).simCursorMs,combatBackup=await exp(p);
 await p.evaluate(()=>window.probe.kill());
 // Exported bytes are exact old production backup output, from real durable state.
 const {s:finalBaseline,backup:finalBackup}=await (async()=>{
   const baseline=await browser.newContext({serviceWorkers:'block'}), v=await baseline.newPage();
   await makeWorker(v,old,FINAL_AT);
   const staged=await v.evaluate(bytes=>window.probe.request('stage',{bytes:Uint8Array.from(bytes)}),Array.from(combatBackup));
   await waitGood(cmd(v,'IMPORT_BACKUP',{stagedId:staged.id},'baseline-import'));
   const s=await finish(v,FINAL_AT);
   assert.equal(active(s),undefined);assert.equal(rr(s,'prototype-receipt').filter(r=>r.data.value.type==='settlement').length,1);
   const backup=await exp(v);
   await baseline.close();
   return {s,backup};
 })();
 await mkdir(OUT,{recursive:true});
 await writeFile(path.join(OUT,spec.label+'-traveling.brc'),travelingBackup);
 await writeFile(path.join(OUT,spec.label+'-mid-combat.brc'),combatBackup);
 await writeFile(path.join(OUT,spec.label+'-expected-final.brc'),finalBackup);
 const expected={old:old.version,workerSha256:old.digest,browser:browser.version(),travelingWall,combatWall,finalWall:FINAL_AT,travelingHash:sha(travelingBackup),combatHash:sha(combatBackup),finalHash:sha(finalBackup)};
 await writeFile(path.join(OUT,spec.label+'-browser-expected.json'),JSON.stringify(expected,null,2)+'\n');
 logs.push({id:'old-production-real-IDB-checkpoints',status:'PASS',commit:old.version.commit,workerSha256:old.digest,travelingWall,combatWall,travelingHash:expected.travelingHash,combatHash:expected.combatHash,expeditionId:active(combat).plan.expeditionId});

 if(next){
   const comparisonStores=['characters','items','wallets','townJobs','quests','receipts','chronicleIndex','expeditionLogs'];
   function legacyFields(now,legacy,at){
     if(Array.isArray(legacy)){assert.equal(now.length,legacy.length,at);for(let j=0;j<legacy.length;j++)legacyFields(now[j],legacy[j],at+'.'+j);return;}
     if(legacy&&typeof legacy==='object'){for(const k of Object.keys(legacy))legacyFields(now?.[k],legacy[k],at+'.'+k);return;}
     assert.deepEqual(now,legacy,at);
   }
   const compareWorld=(s)=>{
     for(const store of comparisonStores){
       const expected=finalBaseline[store],actual=new Map(s[store].map(r=>[r.recordId,r]));
       assert.equal(actual.size,expected.length,store);
       for(const row of expected){
         const other=actual.get(row.recordId);
         assert.ok(other,store+'/'+row.recordId);
         legacyFields(other.data,row.data,store+'/'+row.recordId);
       }
     }
     assert.equal(authority(s).simCursorMs,authority(finalBaseline).simCursorMs);
     assert.equal(active(s),undefined);assert.equal(rr(s,'prototype-receipt').filter(r=>r.data.value.type==='settlement').length,1);
   };
   // Upgrade a live old IDB in place. No import or hand-written rows.
   await makeWorker(p,next,combatWall);
   await waitGood(cmd(p,'continue-game',{},'inplace-continue'));
   const opened=await read(p);
   assert.equal(authority(opened).saveSchemaVersion,spec.schema,'Just opening an old game at the same timestamp should not rewrite it');
   // The first real authority write, not a read-only view, performs migration.
   const upgraded=await finish(p,combatWall+1);
   assert.equal(authority(upgraded).saveSchemaVersion,'record-v2-prototype');
   legacyFields(battle(upgraded),battle(combat),'active-battle');
   legacyFields(upgraded.rngStreams[0].data,combat.rngStreams[0].data,'battle-rng');
   const previous=spec.schema==='record-v1-prototype'?await p.evaluate(()=>new Promise((ok,no)=>{
     const r=indexedDB.open('isekai-beyondrealm-protected-backups-v1');r.onerror=()=>no(r.error);
     r.onupgradeneeded=()=>r.transaction.abort();
     r.onsuccess=()=>{const db=r.result,t=db.transaction('backups','readonly'),q=t.objectStore('backups').getAll();
       t.oncomplete=()=>{db.close();ok(q.result.map(bytes=>Array.from(bytes)));};t.onabort=()=>{db.close();no(t.error);};};
   })):[];
   const previousExact=spec.schema==='record-v1-prototype'?previous.find(bytes=>sha(Buffer.from(bytes))===expected.combatHash):Array.from(combatBackup);
   assert.ok(previousExact,'Did not retain the old production backup for rollback verification');
   compareWorld(await finish(p,FINAL_AT));
   logs.push({id:`${spec.label}-live-old-continue-preserved`,status:'PASS',originalHash:expected.combatHash});

   const fresh=await browser.newContext({serviceWorkers:'block'}), f=await fresh.newPage();
   await makeWorker(f,next,travelingWall);
   const staged=await f.evaluate(bytes=>window.probe.request('stage',{bytes:Uint8Array.from(bytes)}),Array.from(travelingBackup));
   await waitGood(cmd(f,'IMPORT_BACKUP',{stagedId:staged.id},'new-import'));
   const loaded=await read(f);
   legacyFields(active(loaded),active(traveling),'inflight');
   compareWorld(await finish(f,FINAL_AT));
   await fresh.close();
   logs.push({id:`${spec.label}-export-import-in-flight`,status:'PASS',originalHash:expected.travelingHash});

   const rollback=await browser.newContext({serviceWorkers:'block'}), oldAgain=await rollback.newPage();
   await makeWorker(oldAgain,old,combatWall);
   const restaged=await oldAgain.evaluate(bytes=>window.probe.request('stage',{bytes:Uint8Array.from(bytes)}),previousExact);
   await waitGood(cmd(oldAgain,'IMPORT_BACKUP',{stagedId:restaged.id},'rollback-from-upgrade-copy'));
   // Raw old save has real battle state again without relying on v0.2.
   legacyFields(battle(await read(oldAgain)),battle(combat),'rollback-battle');
   compareWorld(await finish(oldAgain,FINAL_AT));
   await rollback.close();
   logs.push({id:`rollback-original-working-in-${spec.label}`,status:'PASS',originalHash:expected.combatHash});
 }
 await ctx.close();
 console.log(JSON.stringify({browser:browser.version(),old:old.version,next:next?.version??null,tests:logs,clockOnly:true},null,2));
}finally{
 await browser.close();http.close();
}
