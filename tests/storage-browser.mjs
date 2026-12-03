// Real Chromium with isolated browser context and RC2 database only.
// Start Vite on loopback first. Example: STORAGE_URL=http://127.0.0.1:43971 node tests/storage-browser.mjs
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const origin = process.env.STORAGE_URL ?? 'http://127.0.0.1:43971';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
const report={engine:'Chromium '+browser.version(),tests:[],fixtureOnly:true};
try {
  const context=await browser.newContext();
  const a=await context.newPage(), b=await context.newPage();
  for(const page of [a,b]){
    await page.route('**/storage-harness.html', route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>RC2 storage QA</title>'}));
    await page.goto(origin+'/storage-harness.html');
  }
  await a.evaluate(async()=>{
    const sc=await import('/tests/storage-scenario.ts'),st=await import('/src/storage/index.ts'), db=await st.openSaveStore(sc.fixtureOptions);
    const snapshot=await db.commit({saveId:sc.SAVE_ID,expectedCommitVersion:null,next:sc.fixtureGenesis()});
    sc.assertThat(snapshot.wallets[0].data.balanceMinorUnits===50,'Missing wallet');
    db.close();
  });
  const commitFrom=(page,amount)=>page.evaluate(async(amount)=>{
    const sc=await import('/tests/storage-scenario.ts'),st=await import('/src/storage/index.ts'),db=await st.openSaveStore(sc.fixtureOptions);
    try {
      const next=await db.read(sc.SAVE_ID);
      next.manifest[0].data.commitVersion=1;
      next.characters[0].data.currentHP=amount;
      await db.commit({saveId:sc.SAVE_ID,expectedCommitVersion:0,next});
      return 'COMMITTED';
    }catch(e){return e.code??String(e);}finally{db.close();}
  },amount);
  const pair=await Promise.all([commitFrom(a,7),commitFrom(b,8)]);
  assert.deepEqual(pair.toSorted(),['COMMITTED','COMMIT_VERSION_CONFLICT'].toSorted());
  report.tests.push('real-two-tab-lock-and-cas');
  await a.evaluate(async()=>{
    const sc=await import('/tests/storage-scenario.ts'),st=await import('/src/storage/index.ts'),db=await st.openSaveStore(sc.fixtureOptions);
    const old=await db.read(sc.SAVE_ID), next=structuredClone(old);
    next.manifest[0].data.commitVersion=2;
    next.characters[0].data.currentMP=2;
    const put=IDBObjectStore.prototype.put;
    let abortedAtSecondStore=false;
    try {
      IDBObjectStore.prototype.put=function(...args){
        if(this.name==='characters'){
          abortedAtSecondStore=true;
          this.transaction.abort();
          throw new DOMException('test fault after manifest write was queued','AbortError');
        }
        return put.apply(this,args);
      };
      await sc.fails(()=>db.commit({saveId:sc.SAVE_ID,expectedCommitVersion:1,next}),'IDB_ABORTED');
    }finally{ IDBObjectStore.prototype.put=put; }
    const current=await db.read(sc.SAVE_ID);
    sc.assertThat(abortedAtSecondStore&&current.manifest[0].data.commitVersion===1&&current.characters[0].data.currentMP===10&&current.wallets[0].data.balanceMinorUnits===old.wallets[0].data.balanceMinorUnits,'partial write after injected abort');
    try {
      IDBObjectStore.prototype.put=function(...args){
        if(this.name==='characters')throw new DOMException('simulated storage budget exhausted','QuotaExceededError');
        return put.apply(this,args);
      };
      await sc.fails(()=>db.commit({saveId:sc.SAVE_ID,expectedCommitVersion:1,next}),'STORAGE_QUOTA_EXCEEDED');
    } finally {IDBObjectStore.prototype.put=put;}
    sc.assertThat((await db.read(sc.SAVE_ID)).manifest[0].data.commitVersion===1,'partial write after quota injection');
    db.close();
  });
  report.tests.push('real-IDB-injected-abort-rollback','real-IDB-injected-quota-error-rollback');
  const worker=await a.evaluate(async()=>{
    const w=new Worker('/tests/storage-browser-worker.ts',{type:'module'});
    try {
      return await new Promise((resolve,reject)=>{ w.onmessage=e=>resolve(e.data);w.onerror=e=>reject(new Error(e.message));w.postMessage('accept'); });
    }finally{w.terminate();}
  });
  assert.deepEqual(worker,{ok:true,sequence:1});
  await b.reload();
  await b.evaluate(async()=>{
    const sc=await import('/tests/storage-scenario.ts'),st=await import('/src/storage/index.ts'),db=await st.openSaveStore(sc.fixtureOptions);
    const current=await db.read(sc.SAVE_ID);
    sc.assertThat(current.commands.length===1&&current.commands[0].data.effectiveSimMs===8&&current.manifest[0].data.commitVersion===2,'Worker durable intake missing after reload');
    const retry=await db.acceptCommand(sc.SAVE_ID,sc.requestFor('worker-intent',sc.START_WALL+99));
    sc.assertThat(retry.data.effectiveSimMs===8&&(await db.read(sc.SAVE_ID)).manifest[0].data.commitVersion===2,'Retry rewrote intent');
    const bytes=st.exportBackup(current);
    const good=db.stageBackup(bytes), damaged=bytes.slice();
    damaged[damaged.length-33]^=1;
    try{db.stageBackup(damaged);throw Error('Damaged backup accepted');}
    catch(e){sc.assertThat(e.code==='INVALID_CHECKPOINT','Wrong backup error');}
    await sc.fails(()=>db.restoreStaged(good,{expectedCommitVersion:2}),'RESTORE_CONFIRMATION_REQUIRED');
    sc.assertThat((await db.read(sc.SAVE_ID)).manifest[0].data.commitVersion===2,'Import rehearsal touched authority');
    db.close();
  });
  report.tests.push('real-Worker-durable-intake-termination-and-reload','real-IDB-dedup-with-fixed-effective-time','real-browser-backup-digest-and-staging');
  console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
