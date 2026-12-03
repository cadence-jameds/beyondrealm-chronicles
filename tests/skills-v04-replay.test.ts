import {expect,it} from 'vitest';
import {canonicalBytes,hex,sha256} from '../src/kernel/canonical';
import {advanceBattle,createCharacter,startBattle,stepBattle} from '../src/rules';
import type {FormationMember} from '../src/rules';

function previousEditionDigest(){
  const seed='a794'.repeat(16);
  const fixtures=[
    {known:['reed-familiar'],priorities:['reed-familiar'],gear:['wood-shield'],enemy:['ember']},
    {known:['dawn-ray'],priorities:['dawn-ray'],gear:['rust-sword'],enemy:['shell']},
    {known:['ember','ember-edge'],priorities:['ember-edge'],gear:['rust-sword'],enemy:[]},
    {known:['low-kick'],priorities:['low-kick'],gear:[],enemy:['ember']},
  ];
  return hex(sha256(canonicalBytes(fixtures.map((q,i)=>{
    const hero=createCharacter({id:'hero',name:'林舟',seed,protagonist:true,gear:q.gear,learned:q.known});
    const foe=createCharacter({id:'enemy-actor',name:'霜光試煉',seed,baseHP:190,baseMP:35,element:'wind',learned:q.enemy});
    const p:FormationMember={character:hero,row:0,column:1,tactics:q.priorities.map(skillId=>({skillId}))};
    const e:FormationMember={character:foe,row:0,column:1,naturalArmor:{armor:21,mdef:4},
      naturalAttack:{range:'RANGED',domain:'weapon:unarmed',dmg:11,durationMs:1750}};
    const state=stepBattle(startBattle([p],[e],seed,0,{id:'edition-check-'+i,expPool:105,rescueKits:1}));
    return advanceBattle(JSON.parse(JSON.stringify(state)),25_000);
  }))));
}
it('preserves v0.4 pre-existing skill labels, cost, RNG, targets and results across persisted casts',()=>{
  expect(previousEditionDigest()).toBe('76ee050fe519340acbc6ce2b96743c72e23b0f604ea78c544e95d7972a8d01c3');
});
