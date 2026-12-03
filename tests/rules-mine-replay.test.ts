import {expect,it} from 'vitest';
import {canonicalBytes,hex,sha256} from '../src/kernel/canonical';
import {advanceBattle,createCharacter,startBattle} from '../src/rules';
import type {FormationMember,Range} from '../src/rules';

export function v01MineReplayDigest(){
  const seed='ab'.repeat(32);
  const opponent:{id:string;name:string;hp:number;atk:number;exp:number;range:Range}[]=[
    {id:'rat',name:'洞穴鼠群',hp:15,atk:6,exp:21,range:'MELEE_ADJACENT'},
    {id:'beetle',name:'岩背甲蟲',hp:34,atk:9,exp:38,range:'MELEE_REACH'},
    {id:'bat',name:'暗穴蝙蝠',hp:21,atk:8,exp:28,range:'RANGED'},
    {id:'queen',name:'礦巢巨甲蟲',hp:154,atk:18,exp:162,range:'MELEE_REACH'},
  ];
  const outcomes=opponent.map(x=>{
    const heroine=createCharacter({id:'hero',name:'林舟',protagonist:true,seed,gear:['rust-sword','linen-coat']});
    const helper=createCharacter({id:'helper',name:'琳',seed,gear:['shortbow'],learned:['spring']});
    const party:FormationMember[]=[{character:heroine,row:0,column:1},{character:helper,row:2,column:2}];
    const enemy=createCharacter({id:x.id,name:x.name,seed,baseHP:x.hp,baseMP:0});
    const enemies:FormationMember[]=[{character:enemy,row:0,column:0,naturalAttack:{domain:'weapon:unarmed',range:x.range,dmg:x.atk,durationMs:1500}}];
    const battle=startBattle(party,enemies,seed,500,{id:'mine-'+x.id,rescueKits:1,expPool:x.exp});
    return advanceBattle(battle,200_000);
  });
  return hex(sha256(canonicalBytes(outcomes)));
}

it('keeps an exact multi-encounter v0.1 mine replay digest',()=>{
  const actual=v01MineReplayDigest();
  expect(actual).toBe('4500cd6a3de766d2d1fcc06b789b6f5140d0a7682f7a9b13f81b36f57ec85e16');
});
