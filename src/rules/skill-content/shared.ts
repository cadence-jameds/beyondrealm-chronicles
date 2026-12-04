import type {Skill,SkillEffect} from '../catalog';
export type Tuning=Partial<Omit<Skill,'name'|'domain'|'summary'|'kind'>>;
const make=(d:Skill['domain'],n:string,summary:string,k:Skill['kind'],mp:number,power:number,castMs:number,recoveryMs:number,cooldownMs:number, extra:Tuning={}):Skill=>
  ({domain:d,name:n,summary,kind:k,range:'SPELL_REMOTE',mp,power,castMs,recoveryMs,cooldownMs,retarget:'RESELECT_AT_RESOLVE',teachDepth:1,...extra});
export const bolt=(d:Skill['domain'],n:string,t:string,mp:number,power:number,castMs:number,cooldownMs:number,extra:Tuning={})=>
  make(d,n,t,'MAGIC',mp,power,castMs,450,cooldownMs,extra);
export const blend=(d:Skill['domain'],n:string,t:string,mp:number,castMs:number,cooldownMs:number,extra:Tuning={})=>
  make(d,n,t,'EFFECT',mp,0,castMs,400,cooldownMs,extra);
export const heal=(d:Skill['domain'],n:string,t:string,mp:number,power:number,castMs:number,cooldownMs:number,extra:Tuning={})=>
  make(d,n,t,'HEAL',mp,power,castMs,450,cooldownMs,extra);
export const ward=(d:Skill['domain'],n:string,t:string,mp:number,power:number,castMs:number,cooldownMs:number,extra:Tuning={})=>
  make(d,n,t,'WARD',mp,power,castMs,450,cooldownMs,extra);
export const fx=(tag:Exclude<SkillEffect['tag'],'ENCHANT'>,amount:number,s:number):SkillEffect=>({tag,amount,durationMs:s*1000});
export const enf=(element:'earth'|'water'|'fire'|'wind',s:number):SkillEffect=>({tag:'ENCHANT',element,durationMs:s*1000});
export const field={radius:4,areaShape:'ALL'} as const;
export const row={radius:4,areaShape:'ROW'} as const;
export const column={radius:4,areaShape:'COLUMN'} as const;
export const adjacent={radius:1} as const;
export const tier2={teachDepth:2,minDomain:1} as const;
export const tier3={teachDepth:3,minDomain:2} as const;
export const self={range:'SELF'} as const;
