import {admitCommand,advanceTimeline,observeWall,resolveClock,type Canonical,type Timeline} from '../kernel';
import {exportBackup,openSaveStore,PROTOTYPE_PROFILE,StorageFault,type Snapshot,type StagedBackup} from '../storage';
import {contract,decode,encode} from './checkpoint';
import {SAVE_ID} from './content';
import {project} from './projection';
import {previewPlan} from './planning';
import {ARGS,reducers,registry} from './simulation';
import {initialGame,type Game} from './town';
import {createTimeline} from '../kernel';
import type {UiIntent,UiReply} from '../ui/model';
import type {Request,Result,Response} from './wire';
const send=(m:Response)=>self.postMessage(m);
const db=openSaveStore({profile:PROTOTYPE_PROFILE,prototype:contract,protectSchemaUpgrade:protect});
let view:'loading'|'title'|'play'|'error'='loading',latest:Snapshot|undefined;
let staged:{id:string;backup:StagedBackup}|undefined;
let sequence=Promise.resolve();
let queued=false;
const current=()=>latest?decode(latest):undefined;
const publish=(banner?:string)=>send({view:project(current(),view,banner)});
const version=(s?:Snapshot):number|null=>s?Number(s.manifest[0]!.data.commitVersion):null;
const freshSeed=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const retryable=(e:unknown)=>e instanceof StorageFault&&e.code==='COMMIT_VERSION_CONFLICT';
async function commit(t:Timeline<Game>,prior:Snapshot|undefined){
 const v=version(prior);latest=await (await db).commit({saveId:SAVE_ID,expectedCommitVersion:v,next:encode(t,v===null?0:v+1)});
}
async function retry<T>(fn:(s:Snapshot|undefined)=>Promise<T>):Promise<T>{
 const store=await db;let last:unknown;
 for(let i=0;i<4;i++){
  latest=await store.read(SAVE_ID);
  try{return await fn(latest);}catch(e){if(!retryable(e))throw e;last=e;}
 }
 throw last;
}
async function advance(includeWall:boolean){
 const result=await retry(async prior=>{
  if(!prior)return false;
  const old=decode(prior),admitted=includeWall?observeWall(old,Date.now()):old;
  const next=advanceTimeline(admitted,registry,reducers,24);
  if(next.state!==old)await commit(next.state,prior);
  return next.status==='YIELD';
 });
 publish();
 if(result&&!queued){
  queued=true;
  setTimeout(()=>{queued=false; sequence=sequence.then(()=>advance(false)).catch(e=>publish(friendly(e)));},0);
 }
}
function friendly(e:unknown){
 if(e instanceof StorageFault){
  if(e.code==='COMMIT_VERSION_CONFLICT')return '另一個分頁剛保存。已保留最後有效存檔，請再試一次。';
  if(e.code==='READ_ONLY_NO_WEB_LOCKS')return '此瀏覽器缺少安全寫入功能，存檔保持唯讀。請改用支援 Web Locks 的瀏覽器。';
  if(e.code==='STORAGE_QUOTA_EXCEEDED')return '本機空間已滿，本次尚未保存。';
 }
 return e instanceof Error?e.message:'尚未保存，請稍後重試。';
}
async function protect(bytes:Uint8Array){
 const off=await new Promise<IDBDatabase>((ok,no)=>{
  const r=indexedDB.open('isekai-beyondrealm-protected-backups-v1',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('backups',{autoIncrement:true});
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
 });
 try{await new Promise<void>((ok,no)=>{const t=off.transaction('backups','readwrite');t.oncomplete=()=>ok();t.onabort=()=>no(t.error);t.objectStore('backups').add(bytes);});}finally{off.close();}
}
async function command(i:UiIntent):Promise<UiReply>{
 const accept=(message:string):UiReply=>({status:'committed',message});
 if(i.type==='new-game'){
  await retry(async s=>{if(!s){const seed=freshSeed();await commit(createTimeline(SAVE_ID,Date.now(),initialGame(SAVE_ID,seed,{starterKit:true})),undefined);}});
  view='play';publish();return accept('新手札已保存');
 }
 if(i.type==='continue-game'){view='play';await advance(true);return accept('已讀取手札');}
 if(i.type.toLowerCase()==='import_backup'){
  if(!staged||staged.id!==i.args.stagedId)throw Error('匯入預覽已失效，請再選擇檔案');
  const store=await db, backup=staged.backup;if(backup.saveId!==SAVE_ID)throw Error('存檔槽位不相容');
  await retry(async p=>{latest=await store.restoreStaged(backup,{expectedCommitVersion:version(p),confirmReplace:true,protectPrevious:protect});});
  staged=undefined;view='play';await advance(true);return accept('匯入完成。先前存檔已保留安全備份。');
 }
 if(i.type==='clock-confirm'||i.type==='clock-reanchor'){
  await retry(async p=>{if(!p)throw Error('找不到本機存檔');if(typeof i.args.id!=='string')throw Error('時間決議無效');
   const r=resolveClock(decode(p),i.intentId,i.args.id,i.type==='clock-confirm'?'CONFIRM_ELAPSED':'REANCHOR_WITHOUT_ELAPSED',Date.now());await commit(r.state,p);});
  await advance(false);return accept('時間決議已保存');
 }
 let commandId='';
 await retry(async p=>{if(!p)throw Error('找不到本機存檔');const old=decode(p);
  const a=admitCommand(old,{intentId:i.intentId,intentType:i.type,argsSchemaVersion:ARGS,args:i.args as Canonical},Date.now(),registry);
  commandId=a.command.commandId;if(!a.reused)await commit(a.state,p);
 });
 publish('已接收，等待處理');
 await advance(false);
 const match=current()?.commands.find(c=>c.commandId===commandId);
 if(match?.status==='COMMITTED')return accept(String(match.resultOrReason??'已保存'));
 if(match?.status==='REJECTED_WITH_REASON')return {status:'rejected',message:String(match.resultOrReason??'條件不符')};
 return {status:'pending',message:match?.blockedReason?'已接收，等待時鐘確認':'已接收，待補算到指令生效時刻'};
}
async function work(r:Request):Promise<Result>{
 switch(r.op){
 case 'boot':{
  const store=await db;latest=await store.read(SAVE_ID);view='title';publish(store.readOnly?'本機存檔目前只能讀取':undefined);
  return null;}
 case 'tick':if(view==='play')await advance(true);return null;
 case 'preview':{const t=current();return t?previewPlan(t,r.args):{blockedReason:'先開始新遊戲或讀取手札。'};}
 case 'command':return command(r.intent);
 case 'export':{
  const s=await (await db).read(SAVE_ID);if(!s)throw Error('沒有可以匯出的存檔');
  return {bytes:exportBackup(s,contract)};}
 case 'stage':{
  const b=(await db).stageBackup(r.bytes);const id=b.checkpointIntegrityHash;staged={id,backup:b};
  return {id,summary:`已檢查此原型備份，版本 ${b.commitVersion}。匯入後取代目前進度，舊進度另留安全備份。`};}
 }
}
self.addEventListener('message',(event:MessageEvent<Request>)=>{
 const r=event.data;
 sequence=sequence.then(async()=>{
  try{send({id:r.id,result:await work(r)});}
  catch(e){const problem=friendly(e);if(r.op==='boot'){view='error';publish(problem);}if(r.op==='command')send({id:r.id,result:{status:'rejected',message:problem}});else send({id:r.id,error:problem});}
 });
});
