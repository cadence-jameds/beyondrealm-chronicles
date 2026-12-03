import {mountGameUI} from './ui';
import type {GameView,UiReply} from './ui/model';
import type {Request,Response,Result} from './game/wire';
const app=document.querySelector<HTMLElement>('#app')!;
const w=new Worker(new URL('./game/worker.ts',import.meta.url),{type:'module',name:'beyondrealm-simulation'});
const subscribers=new Set<(v:GameView)=>void>();
const outstanding=new Map<number,{resolve:(v:Result)=>void;reject:(reason:unknown)=>void}>();
let v:GameView={version:'0.2.0-prototype',phase:'loading',phaseMessage:'正在讀取本機手札'};
let id=0,ticking=false,offlineReady=false;
function publish(next:GameView){v=offlineReady?{...next,offlineStatus:'已備妥離線資產；可斷開網際網路'}:next;for(const fn of subscribers)fn(v);}
w.onmessage=(e:MessageEvent<Response>)=>{
 const m=e.data;
 if('view'in m){publish(m.view);return;}
 const o=outstanding.get(m.id);if(!o)return;outstanding.delete(m.id);
 if('error'in m)o.reject(Error(m.error));else o.resolve(m.result);
};
w.onerror=(e)=>{
 const message=e.message||'無法啟動本機模擬。你原有的存檔沒有被更動。';
 publish({...v,phase:'error',phaseMessage:message});
 for(const h of outstanding.values())h.reject(Error(message));outstanding.clear();
};
type WithoutId<T>=T extends {id:number}?Omit<T,'id'>:never;
function request(r:WithoutId<Request>):Promise<Result>{const k=++id;return new Promise((resolve,reject)=>{outstanding.set(k,{resolve,reject});w.postMessage({...r,id:k});});}
mountGameUI(app,{
 subscribe(fn){subscribers.add(fn);fn(v);return()=>subscribers.delete(fn);},
 async command(intent){try{return await request({op:'command',intent}) as UiReply;}catch(e){return {status:'rejected',message:e instanceof Error?e.message:'尚未保存'};}},
 async preview(args){return (await request({op:'preview',args})) as import('./ui/model').UiPlanPreview;},
 async exportSave(){const r=await request({op:'export'});if(!r||!('bytes'in r))throw Error('無存檔');return new Blob([new Uint8Array(r.bytes)],{type:'application/octet-stream'});},
 async stageImport(bytes){const r=await request({op:'stage',bytes});if(!r||!('summary'in r))throw Error('無法驗證存檔');return r;},
});
void request({op:'boot'}).catch(()=>{});
async function tick(){if(ticking||v.phase!=='play')return;ticking=true;try{await request({op:'tick'});}catch{/* UI shows the last intact committed view. */}finally{ticking=false;}}
setInterval(()=>{if(!document.hidden)void tick();},1250);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void tick();});
if(import.meta.env.PROD&&'serviceWorker'in navigator){
 void navigator.serviceWorker.register(new URL('./sw.js',document.baseURI)).then(()=>navigator.serviceWorker.ready).then(()=>{offlineReady=true;publish(v);}).catch(()=>{});
}
