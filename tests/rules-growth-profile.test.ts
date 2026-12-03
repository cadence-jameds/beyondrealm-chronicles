import {expect,it} from 'vitest';
import {createCharacter,grantExp,maxHP,maxMP,nextLevelExp,spendAttribute} from '../src/rules';

function summarize(raw:number[]){
  const r=[...raw].sort((a,b)=>a-b);
  // Nearest-rank quantiles in each fixed-seed cohort. Raw observations are integer HP/MP.
  const p=(q:number)=>r[Math.max(0,Math.ceil(r.length*q)-1)]!;
  return {min:r[0],p5:p(.05),p50:p(.50),p95:p(.95),max:r.at(-1),mean:Math.round(r.reduce((a,b)=>a+b,0)*100/r.length)/100};
}
it('characterizes prototype growth in two deterministic cohorts at Lv.1/20/50/100',()=>{
  const levels=[1,20,50,100];
  const expNeeded=levels.map(l=>Array.from({length:l-1},(_,i)=>nextLevelExp(i+1)).reduce((a,b)=>a+b,0));
  const rows:Array<{species:string;level:number;hp:ReturnType<typeof summarize>;mp:ReturnType<typeof summarize>}>=[];
  for(const species of ['human','sample-nonhuman']){
    const characters=Array.from({length:128},(_,i)=>createCharacter({
      id:`profile-${i}`, name:`成長樣本 ${i}`, seed:(i+1).toString(16).padStart(64,'0'), species,
      ...(species==='human'?{}:{attributes:{STR:9,VIT:8,DEX:11,AGI:9,INT:12,WIS:11}}),
    }));
    levels.forEach((level,j)=>{
      const cohort=characters.map(c=>grantExp(c,expNeeded[j]!));
      expect(cohort.every(c=>c.characterLevel===level&&c.currentHP<=maxHP(c)&&c.currentMP<=maxMP(c))).toBe(true);
      const hp=summarize(cohort.map(maxHP)),mp=summarize(cohort.map(maxMP));
      rows.push({species,level,hp,mp});
      if(level===100){
        expect((hp.max??0)-(hp.min??0)).toBeGreaterThan(145);
        expect((mp.max??0)-(mp.min??0)).toBeGreaterThan(65);
        expect(cohort.every(c=>maxHP(spendAttribute(c,'VIT',1))>maxHP(c))).toBe(true);
      }
    });
  }
  console.log(JSON.stringify({version:'br-prototype-rules-v1',cohortSize:128,rows}));
},20000);
