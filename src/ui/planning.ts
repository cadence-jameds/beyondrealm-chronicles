import type { UiAction, UiArgs, UiDurationRange, UiField, UiPlanPreview, UiValue } from './model';

/** All inputs are UI preferences only; the engine independently checks every command. */
export function bindFields(base:UiAction, saved:UiArgs):{data:UiField[];args:UiArgs} {
 const args:Record<string,UiValue>={...base.args};
 const data=(base.fields??[]).map(field=>{
  const value=saved[field.key];
  if(field.kind==='select'){
   const chosen=typeof value==='string'&&field.options.some(o=>o.value===value)?value:field.value??field.options[0]?.value??'';
   args[field.key]=chosen;return {...field,value:chosen};
  }
  if(field.kind==='number'){
   const n=typeof value==='number'&&Number.isSafeInteger(value)?value:field.value??field.min??0;
   const chosen=Math.min(field.max??Number.MAX_SAFE_INTEGER,Math.max(field.min??Number.MIN_SAFE_INTEGER,n));
   args[field.key]=chosen;return {...field,value:chosen};
  }
  if(field.kind==='boolean'){const chosen=typeof value==='boolean'?value:field.value??false;args[field.key]=chosen;return {...field,value:chosen};}
  const chosen=(typeof value==='string'?value:field.value??'').slice(0,field.maxLength??1024);args[field.key]=chosen;return {...field,value:chosen};
 });
 return {data,args};
}
export function readPreferences(serialized:string|null):UiArgs {
 if(!serialized)return {};
 try {
  const v:unknown=JSON.parse(serialized);
  if(!v||typeof v!=='object'||Array.isArray(v))return {};
  return Object.fromEntries(Object.entries(v).filter(([key,val])=>/^[a-z][a-zA-Z0-9_-]{0,30}$/.test(key)&&(typeof val==='string'||typeof val==='boolean'||Number.isSafeInteger(val))));
 } catch { return {}; }
}
export function duration(ms:number):string {
 if(!Number.isFinite(ms)||ms<0)return '目前無法估算';
 const mins=Math.floor(ms/60_000);
 if(mins===0)return ms===0?'0 分鐘':ms<1000?'不到 1 秒':Math.floor(ms/1000)+' 秒';
 const hours=Math.floor(mins/60), remainder=mins%60;
 return hours?`${hours} 小時${remainder?' '+remainder+' 分':''}`:`${mins} 分鐘`;
}
const localDay=new Intl.DateTimeFormat('zh-TW',{year:'numeric',month:'numeric',day:'numeric'});
const localTime=new Intl.DateTimeFormat('zh-TW',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const valid=(ms:number)=>Number.isFinite(ms)&&Math.abs(ms)<8.64e15;
export function localStamp(ms:number|undefined):string {
 if(ms===undefined||!valid(ms))return '尚無可用時間';
 return `${localDay.format(ms)} ${localTime.format(ms)}`;
}
export function range(v:UiDurationRange|undefined,absolute=false):string {
 if(!v||!valid(v.minMs)||!valid(v.maxMs)||v.minMs>v.maxMs||v.minMs<0)return '目前無法估算';
 const a=absolute?localStamp(v.minMs):duration(v.minMs);
 const b=absolute?(localDay.format(v.minMs)===localDay.format(v.maxMs)?localTime.format(v.maxMs):localStamp(v.maxMs)):duration(v.maxMs);
 if(v.minMs===v.maxMs||(!absolute&&a===b))return a;
 return `${a} ～ ${b}`;
}
export const breakdown:readonly [keyof Pick<UiPlanPreview,'outbound'|'route'|'exploration'|'battles'|'restAndEvents'|'return'>,string][]=
 [['outbound','前往目的地'],['route','探索路線移動'],['exploration','基礎探索'],['battles','戰鬥預留'],['restAndEvents','休整與事件預留'],['return','預估返程']];
