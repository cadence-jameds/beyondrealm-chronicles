import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const origin=process.env.KERNEL_URL??'http://127.0.0.1:43972';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
try{
  const context=await browser.newContext();
  const page=await context.newPage();
  await page.route('**/kernel-harness.html',route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>RC2 Worker closure</title>'}));
  await page.goto(origin+'/kernel-harness.html');
  const run=async mode=>{
    const r=await page.evaluate(async mode=>{
      const worker=new Worker('/tests/kernel-browser-worker.ts',{type:'module'});
      try{return await new Promise((resolve,reject)=>{worker.onmessage=e=>resolve(e.data);worker.onerror=e=>reject(Error(e.message));worker.postMessage(mode);});}
      finally{worker.terminate();}
    },mode);
    assert.ok(r.ok,JSON.stringify(r));return r.value;
  };
  const golden=await run('golden');
  assert.deepEqual(golden,{kind:'golden',draws:500,trials:72});
  const prepared=await run('prepare');
  assert.deepEqual(prepared,{kind:'prepare',commandSequence:1,effectiveSimMs:8});
  const trace=[];
  for(let i=0;i<6;i++){await page.reload();trace.push(await run('step'));}
  assert.deepEqual(trace.map(t=>t.kind),['OPEN','EVENT','ENTER_COMMANDS','COMMAND','CLOSE','IDLE']);
  assert.deepEqual(trace.map(t=>t.balance),[50,55,55,55,55,55]);
  assert.deepEqual(trace.map(t=>t.cmd),['DURABLE_PENDING','DURABLE_PENDING','DURABLE_PENDING','COMMITTED','COMMITTED','COMMITTED']);
  assert.deepEqual(trace.map(t=>t.closed),[0,0,0,0,8,8]);
  assert.deepEqual(trace.map(t=>t.receipts),[0,1,1,1,1,1]);
  console.log(JSON.stringify({browser:'Chromium '+browser.version(),profile:'isekai-e01-fixture-rc2',evidence:'new dedicated Worker and document reload for every exact RC2 commit',golden,trace},null,2));
}finally{await browser.close();}
