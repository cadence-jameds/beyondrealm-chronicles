import {describe,expect,it} from 'vitest';
import {
  advanceBattle,allocateEncounterExp,assertCharacterState,attackGeometry,attributeCost,createCharacter,domains,equip,
  grantExp,learn,maxHP,maxMP,nextLevelExp,proficiencyModifiers,recordUse,requestBattleWithdrawal,spendAttribute,startBattle,stepBattle,
  talents,trainingLevel,
} from '../src/rules';
import type {BattleState,FormationMember,TacticRule} from '../src/rules';
import {canonicalBytes} from '../src/kernel/canonical';

const SEED='3d'.repeat(32);
const base=(id:string,options:Partial<Parameters<typeof createCharacter>[0]>={})=>createCharacter({name:id,id,seed:SEED,...options});
const f=(character:ReturnType<typeof base>,row:number,column:number,tactics?:readonly TacticRule[]):FormationMember=>({character,row,column,...(tactics?{tactics}:{})});
const team=(options:Partial<Parameters<typeof createCharacter>[0]>={})=>f(base('hero',{protagonist:true,gear:['rust-sword'],...options}),0,1);
const run=(p:FormationMember[],e:FormationMember[],id='battle-mine-test')=>startBattle(p,e,SEED,0,{id});
const until=(state:BattleState,predicate:(s:BattleState)=>boolean)=>{
  for(let i=0;i<1000&&!predicate(state)&&state.dueAt!==null;i++)state=stepBattle(state);
  if(!predicate(state))throw new Error('Test condition was not reached');
  return state;
};

describe('G03 prototype growth',()=>{
  it('pins six attributes, sixteen talents, two distinct personal talents, skill learning and two-hand occupancy',()=>{
    const p=team().character;
    expect(Object.keys(p.attributes)).toEqual(['STR','VIT','DEX','AGI','INT','WIS']);
    expect(Object.values(p.attributes)).toEqual([10,10,10,10,10,10]);
    expect(Object.keys(talents)).toHaveLength(16);
    expect(domains).toHaveLength(22);
    expect(new Set(p.talentIds).size).toBe(2);
    expect(createCharacter({name:'Hero',id:'hero',seed:SEED}).talentIds).toEqual(p.talentIds);
    const spell=learn(equip(equip(p,'wood-shield'),'shortbow'),'ember');
    expect(spell.equipped).toEqual({HAND_MAIN:'shortbow',HAND_OFF:'shortbow'});
    expect(spell.learned).toEqual(['ember']);
    expect(equip(spell,'wood-shield').equipped).toEqual({HAND_OFF:'wood-shield'});
    expect(()=>learn(p,'sword-arc')).toThrow('領域熟練度不足');
    expect(()=>learn(spell,'ember')).toThrow('已習得');
  });
  it('keeps exact EXP and 495 free points, never refills HP/MP, and caps one basic attribute',()=>{
    let c=team({currentHP:21,currentMP:3}).character;
    const cap=Array.from({length:99},(_,i)=>nextLevelExp(i+1)).reduce((a,b)=>a+b,0);
    expect(cap).toBe(162202);
    c=grantExp(c,cap+1);
    expect(c.characterLevel).toBe(100);expect(c.exp).toBe(0);expect(c.freePoints).toBe(495);
    expect([c.currentHP,c.currentMP]).toEqual([21,3]);
    expect(c.growth).toHaveLength(99);
    expect(c.growth.every(r=>r.hp>=2&&r.hp<=7&&r.mp>=0&&r.mp<=2)).toBe(true);
    expect(grantExp(grantExp(team({currentHP:21,currentMP:3}).character,1000),cap-999)).toEqual(c);
    const updated=spendAttribute(c,'VIT',90);
    expect(updated.freePoints).toBe(225);expect(updated.spentPoints).toBe(270);
    expect(maxHP(updated)-maxHP(c)).toBe(600);expect(maxMP(updated)).toBe(maxMP(c));
    expect(()=>spendAttribute(updated,'WIS',90)).toThrow('自由點數不足');
    expect(attributeCost(5)).toBe(1);expect(attributeCost(100)).toBeNull();
    expect(()=>assertCharacterState(updated)).not.toThrow();
    expect(()=>assertCharacterState({...updated,freePoints:500})).toThrow('自由點數');
    expect(()=>assertCharacterState({...updated,equipped:{HAND_MAIN:'shortbow'}})).toThrow('裝備占用');
    expect(()=>assertCharacterState({...updated,lifeState:'DEAD'})).toThrow('傷勢或生命狀態');
    expect(allocateEncounterExp(7,['z','a','b'])).toEqual({a:3,b:2,z:2});
  });
  it('records real fixed-point advancement; complementary elements can help while opposed ones do not',()=>{
    const p=team({talents:['ember-heart','steady-hand']}).character;
    expect(recordUse(p,'magic:fire').deltaQ).toBe(1150000);
    const c={...p,proficiency:{'magic:earth':{level:2,progressQ:0},'magic:water':{level:3,progressQ:0},'magic:wind':{level:1,progressQ:0}}};
    expect(trainingLevel(c)).toBe(6);
    expect(proficiencyModifiers(c,'magic:fire').map(m=>m.factorQ)).toEqual([1150000,1050000,950000,950000]);
    let trained=p;
    for(let i=0;i<7;i++)trained=recordUse(trained,'magic:fire').character;
    expect(trained.proficiency['magic:fire']).toEqual({level:1,progressQ:50000});
    expect(p.proficiency).toEqual({});
  });
});

describe('G05 deterministic encounter',()=>{
  it('reads the same formation geometry in both sides’ local frame, and shows move cost rather than teleport attacks',()=>{
    const a=team(),t=f(base('rat',{baseHP:10}),0,2);
    expect(attackGeometry(a,t,'MELEE_ADJACENT').legal).toBe(true);
    expect(attackGeometry({...a,row:1},t,'MELEE_ADJACENT').legal).toBe(false);
    expect(attackGeometry({...a,row:1},t,'MELEE_REACH').legal).toBe(true);
    expect(attackGeometry({...a,row:2},t,'RANGED').legal).toBe(true);
    const start=stepBattle(run([{...a,row:1}],[t]));
    const started=start.logs.find(l=>l.runner==='hero'&&l.kind==='STARTED');
    expect(started?.skillId).toBe('move');
    expect(start.party[0]!.row).toBe(1);
    const moved=until(start,s=>s.logs.some(l=>l.kind==='MOVED'&&l.runner==='hero'));
    expect(moved.party[0]!.row).toBe(0);expect(moved.formationVersion).toBeGreaterThan(0);
  });
  it('charges once at start, resolves deterministic multi-target skills once, and survives a serialization boundary',()=>{
    const party=[f(learn(team({currentMP:8}).character,'stone-sweep'),2,1,[{skillId:'stone-sweep'}])];
    const enemies=[f(base('rat-a',{baseHP:5}),0,0),f(base('rat-b',{baseHP:5}),0,1)];
    const original=run(party,enemies);
    const started=stepBattle(original);
    expect(original.party[0]?.character.currentMP).toBe(8);
    expect(started.party[0]?.character.currentMP).toBe(1);
    expect(()=>canonicalBytes(started)).not.toThrow();
    const resumed=JSON.parse(JSON.stringify(started)) as BattleState;
    const completed=advanceBattle(resumed,20000);
    expect(advanceBattle(original,20000)).toEqual(completed);
    expect(completed.status).toBe('WON');
    const cast=completed.logs.find(l=>l.runner==='hero'&&l.kind==='RESOLVED'&&l.skillId==='stone-sweep')!;
    expect(completed.logs.filter(l=>l.token===cast.token&&l.kind==='HIT')).toHaveLength(2);
    expect(completed.logs.filter(l=>l.token===cast.token&&l.kind==='RESOLVED')).toHaveLength(1);
    expect(completed.party[0]?.character.proficiency['magic:earth']?.progressQ).toBe(cast.deltaQ);
  });
  it('interrupts a paid action on Downed and takes the bounded protagonist-protection path without reentering combat',()=>{
    const p=f(learn(team({currentHP:1,currentMP:8}).character,'stone-sweep'),0,1,[{skillId:'stone-sweep'}]);
    const e=f(base('pitcher',{learned:['ember']}),0,1,[{skillId:'ember'}]);
    const start=stepBattle(run([p],[e]));
    const done=advanceBattle(start,10000);
    expect(done.status).toBe('PROTECTED_RECOVERY');expect(done.retreatLocked).toBe(true);
    expect(done.party[0]?.character.lifeState).toBe('ALIVE');expect(done.party[0]?.character.currentMP).toBe(1);
    expect(done.party[0]?.character.proficiency['magic:earth']).toBeUndefined();
    expect(done.logs.filter(l=>l.kind==='ABORT_REQUESTED')).toHaveLength(1);
    expect(done.logs.find(l=>l.skillId==='stone-sweep'&&l.kind==='INTERRUPTED')).toBeTruthy();
    expect(done.dueAt).toBeNull();expect(done.now).toBeGreaterThan(done.downed[0]!.at);
  });
  it('keeps independent simultaneous casualty records, and a real kit stabilizes without lifting the return lock',()=>{
    const p=team({currentHP:1}),partner=f(base('lint',{baseHP:60,currentHP:1}),0,2);
    const safe=f(base('isla',{baseHP:80}),1,2);
    const e=f(base('pitcher',{learned:['stone-sweep']}),0,1,[{skillId:'stone-sweep',target:'CLOSEST'}]);
    const battle=startBattle([p,partner,safe],[e],SEED,0,{id:'dual-casualty',rescueKits:1});
    const done=advanceBattle(battle,20000);
    expect(done.downed.filter(r=>r.at===2300)).toHaveLength(2);
    expect(done.logs.filter(l=>l.kind==='ABORT_REQUESTED')).toHaveLength(1);
    expect(done.rescueKits).toBe(0);expect(done.status).toBe('RETREAT');
    expect(done.party[0]?.combatStatus).toBe('STABILIZED');
    expect(done.retreatLocked).toBe(true);
  });
});

describe('G05 positive time and single defensive roll',()=>{
  it('counts an actual miss as one technique; armor and shield are not consulted on a missed hit',()=>{
    let evidence:{miss:BattleState;token:string}|undefined;
    for(let i=0;i<100&&!evidence;i++){
      const p=team({gear:['rust-sword'],talents:['steady-hand','warm-palm']});
      const e=f(base('armored',{gear:['wood-shield','linen-coat']}),0,1);
      const ended=advanceBattle(startBattle([p],[e],i,0,{id:'miss-proof'}),1800);
      const m=ended.logs.find(x=>x.runner==='hero'&&x.kind==='HIT'&&x.detail==='未命中。');
      if(m?.token)evidence={miss:ended,token:m.token};
    }
    expect(evidence).toBeDefined();
    const {miss,token}=evidence!;
    expect(miss.logs.filter(x=>x.token===token&&x.kind==='RESOLVED')).toHaveLength(1);
    expect(miss.logs.some(x=>x.kind==='BLOCK'&&x.token?.startsWith(token+':hit:'))).toBe(false);
    expect(miss.party[0]?.character.proficiency['weapon:sword_1h']?.progressQ).toBe(1_150_000);
  });
  it('successful passive block emits one block receipt and confers one shield progression',()=>{
    let proof:BattleState|undefined;
    for(let i=0;i<100&&!proof;i++){
      const p=team({gear:['rust-sword','wood-shield'],talents:['ward-leaning','warm-palm']});
      const e=f(base('creature',{baseHP:100}),0,1);
      const result=advanceBattle(startBattle([p],[e],i,0,{id:'shield-proof'}),1500);
      if(result.logs.some(x=>x.kind==='BLOCK'&&x.runner==='hero'))proof=result;
    }
    expect(proof).toBeDefined();
    expect(proof!.logs.filter(x=>x.kind==='BLOCK'&&x.runner==='hero')).toHaveLength(1);
    expect(proof!.party[0]?.character.proficiency['weapon:shield']?.progressQ).toBe(1_150_000);
  });
});

it('after durable request reaches the next combat boundary, avoids initiating new ordinary attacks',()=>{
 const hero=team({learned:['ember'],currentMP:1});
 const enemy=f(base('watcher',{baseHP:35}),0,1);
 const started=stepBattle(run([hero],[enemy],'manual-return-proof'));
 expect(started.logs.find(l=>l.runner==='hero'&&l.kind==='STARTED')?.tacticTrace).toContain('流火：MP 不足。');
 expect(()=>requestBattleWithdrawal(started,started.dueAt!)).toThrow('還有交戰事件待處理');
 const requested=requestBattleWithdrawal(started,1);
 expect(requested.status).toBe('ACTIVE');
 const done=advanceBattle(requested,15000);
 expect(done.status).toBe('RETREAT');expect(done.abortReason).toBe('MANUAL_RETREAT');
 expect(done.logs.filter(l=>l.kind==='STARTED')).toHaveLength(2);
 expect(done.now).toBeGreaterThan(started.dueAt!);
});
