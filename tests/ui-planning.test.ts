import {describe, expect, it} from 'vitest';
import {bindFields,duration,localStamp,range,readPreferences} from '../src/ui/planning';
import type {UiAction} from '../src/ui/model';

describe('adventure folio read-only planning',()=>{
 const base:UiAction={type:'depart',label:'出發',args:{region:'mine',shortcut:false},fields:[
  {key:'depth',kind:'select',label:'深度',value:'1',options:[{value:'1',label:'外圍'},{value:'2',label:'支線'}]},
  {key:'ration',kind:'number',label:'補給',value:2,min:0,max:5},
  {key:'light',kind:'boolean',label:'照明',value:false},
 ]};
 it('retains permitted choices without accepting stale supply or impossible depth',()=>{
  expect(bindFields(base,{depth:'99',ration:30,light:true,region:'other'}).args).toEqual({
   region:'mine',shortcut:false,depth:'1',ration:5,light:true
  });
  expect(bindFields(base,{depth:'2',ration:-2,light:'yes'}).args).toEqual({
   region:'mine',shortcut:false,depth:'2',ration:0,light:false
  });
 });
 it('reads only simple view preferences, not arbitrary state',()=>{
  expect(readPreferences('{"depth":"2","ration":3,"valid":true,"complex":{"x":3},"array":[1],"fraction":1.4}')).toEqual({depth:'2',ration:3,valid:true});
  expect(readPreferences('{"unfinished"')).toEqual({});
 });
 it('displays absolute return estimates in local time, with both dates across midnight',()=>{
  const a=new Date(2026,11,3,23,50).getTime(),b=new Date(2026,11,4,0,15).getTime();
  expect(range({minMs:a,maxMs:b},true)).toBe('2026/12/3 23:50 ～ 2026/12/4 00:15');
  expect(range({minMs:a,maxMs:a},true)).toBe(localStamp(a));
  expect(range({minMs:b,maxMs:a},true)).toBe('目前無法估算');
 });
 it('never renders a usable ETA for missing or invalid data',()=>{
  expect(range(undefined,true)).toBe('目前無法估算');
  expect(duration(-1)).toBe('目前無法估算');
  expect(range({minMs:0,maxMs:60000})).toBe('0 分鐘 ～ 1 分鐘');
  expect(range({minMs:4800000,maxMs:6300000})).toBe('1 小時 20 分 ～ 1 小時 45 分');
 });
});
