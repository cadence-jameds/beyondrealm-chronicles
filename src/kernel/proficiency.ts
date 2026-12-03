import {assertMachineId,compareAscii,hex,sha256} from './canonical';
export const PROFICIENCY_Q=1_000_000;
export interface Proficiency {level:number; progressQ:number}
export interface ProficiencyModifier {modifierPriority:number;modifierId:string;factorQ:number}
function safe(n:number):number{if(!Number.isSafeInteger(n)||n<0)throw Error('INVALID_PROFICIENCY_INTEGER');return n;}
export function roundHalfUp(n:bigint,d:bigint):bigint{if(n<0n||d<=0n)throw Error('INVALID_PROFICIENCY_RATIO');return (2n*n+d)/(2n*d);}
export function proficiencyCostQ(level:number):number {safe(level);if(level>=20)throw Error('INVALID_PROFICIENCY_LEVEL');return ((8+3*level)*100+55*level*level)*10_000;}
export function validatedInvG(bytes:Uint8Array,tMax:number,expectedHash:string):readonly number[] {
  safe(tMax);if(bytes.length!==(tMax+1)*4||hex(sha256(bytes))!==expectedHash)throw Error('PROFICIENCY_TABLE_INTEGRITY');
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const out=Array.from({length:tMax+1},(_,i)=>d.getUint32(i*4));
  if(out[0]!==PROFICIENCY_Q||out.some((n,i)=>n===0||i>0&&n>out[i-1]!))throw Error('INVALID_PROFICIENCY_TABLE');
  return Object.freeze(out);
}
export function proficiencyDeltaQ(table:readonly number[],T:number,modifiers:readonly ProficiencyModifier[]=[]):number {
  const initial=table[safe(T)];if(initial===undefined)throw Error('PROFICIENCY_TABLE_RANGE');
  const sorted=[...modifiers].sort((a,b)=>a.modifierPriority-b.modifierPriority||compareAscii(a.modifierId,b.modifierId));
  const ids=new Set<string>();let d=BigInt(safe(initial));
  for(const m of sorted){
    assertMachineId(m.modifierId);safe(m.modifierPriority);if(ids.has(m.modifierId))throw Error('DUPLICATE_PROFICIENCY_MODIFIER');ids.add(m.modifierId);
    d=roundHalfUp(d*BigInt(safe(m.factorQ)),BigInt(PROFICIENCY_Q));
  }
  return safe(Number(d));
}
export function applyProficiency(before:Proficiency,deltaQ:number):Proficiency {
  let {level,progressQ}=before;safe(level);safe(progressQ);safe(deltaQ);
  if(level>20||level===20&&progressQ!==0||level<20&&progressQ>=proficiencyCostQ(level))throw Error('INVALID_PROFICIENCY_STATE');
  if(level===20)return {level,progressQ:0};
  progressQ=safe(progressQ+deltaQ);
  while(level<20 && progressQ>=proficiencyCostQ(level)){progressQ-=proficiencyCostQ(level);level++;}
  return {level,progressQ:level===20?0:progressQ};
}
export function proficiencyTotal(domains:Readonly<Record<string,Proficiency>>):number {
  return safe(Object.values(domains).reduce((n,p)=>{applyProficiency(p,0);return n+p.level;},0));
}
