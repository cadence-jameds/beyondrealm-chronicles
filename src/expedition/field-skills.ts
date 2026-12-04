import {entityId} from '../kernel/canonical';
import {fieldSkillRules, type FieldRule} from '../rules/skill-content/exploration';
import {graphEdge,graphNode,regionGraph} from './regions';
import {LIFT} from './map';
import type {Expedition, ExpeditionContext, FieldAction, FieldCaster, NodeId} from './types';

export { fieldSkillRules };
export function pinFieldSkills(snapshot:Record<string,readonly string[]>|undefined,party:readonly string[]){
 if(snapshot===undefined)return {};
 const entries=Object.entries(snapshot);
 if(entries.length>party.length||entries.some(([id,list])=>!party.includes(id)||!Array.isArray(list)||list.length>11||new Set(list).size!==list.length||list.some(x=>!Object.hasOwn(fieldSkillRules,x))))throw new Error('INVALID_EXPEDITION_FIELD_SKILLS');
 return {fieldSkillSnapshot:Object.fromEntries(entries.filter(([,list])=>list.length>0).map(([id,list])=>[id,[...list]]))};
}
function canUse(rule:FieldRule, id:NodeId, state:Expedition, ctx:ExpeditionContext, caster:FieldCaster, discovered:readonly NodeId[]){
 const graph=regionGraph(state.plan.dungeonId), node=graphNode(id), facts=ctx.facts;
 if(id===graph.guardianNodeId)return false;
 switch(rule.id){
  case 'brace-timbers':return id==='mine.n06'&&!facts?.['mine.n06:COMPLETED']&&!!ctx.toolkits;
  case 'lubricate-gears':return id===LIFT&&!facts?.ElevatorRepaired&&(!!ctx.toolkits||!!ctx.engineerAvailable);
  case 'quiet-bell':return id==='ruins.n04'&&!facts?.['ruins.n04:COMPLETED']&&!!ctx.toolkits;
 }
 if(rule.benefit==='ADJACENT_DISCOVERY'&&!discovered.length)return false;
 if(rule.benefit==='CLUE'&&facts?.[`${id}:CLUE_CONFIRMED`])return false;
 switch(rule.trigger){
  case 'ENTRY':return id===graph.entry;
  case 'JUNCTION':return id===(graph.id==='mine'?'mine.n02':`${graph.id}.n02`);
  case 'RESOURCE':return !ctx.cargoFull&&(graph.id==='mine'?id==='mine.n04'||id==='mine.n05':node.surveyDrop&&id.endsWith('.n03'));
  case 'REST':return (node.restSite||id===graph.entry||id==='mine.n03')&&typeof caster.hp==='number'&&typeof caster.maxHP==='number'&&caster.hp>0&&caster.maxHP-caster.hp>=8;
  case 'LOOKOUT':return (graph.id==='mine'?id==='mine.n11':id.endsWith('.n07'))&&(rule.benefit!=='MP'||caster.maxMP-caster.mp>=rule.amount-rule.mp);
  case 'HAZARD':return graph.id==='mine'?id==='mine.n10':id.endsWith('.n05');
  default:return false;
 }
}
/** Stable order follows pinned party and ability order, without sampling encounter RNG. */
export function selectFieldSkill(state:Expedition,ctx:ExpeditionContext):{action:FieldAction;rule:FieldRule}|null{
 const id=state.currentNodeId, snapshot=state.plan.fieldSkillSnapshot;
 if(!id||!snapshot||!ctx.fieldCasters?.length||state.returnRequested||state.retreatLocked)return null;
 const graph=regionGraph(state.plan.dungeonId);
 const candidates=graph.nodes.filter(n=>!state.traveled.includes(n.id)&&!ctx.facts?.[`${n.id}:DISCOVERED`]&&graphEdge(id,n.id,false)).map(n=>n.id);
 for(const characterId of state.plan.partyCharacterIds){
  const caster=ctx.fieldCasters.find(c=>c.characterId===characterId);
  if(!caster||!Number.isSafeInteger(caster.mp)||caster.mp<0||caster.hp===0)continue;
  for(const skillId of snapshot[characterId]??[]){
   if(state.fieldSkillUses?.includes(skillId))continue;
   const rule=fieldSkillRules[skillId];
   if(!rule||caster.mp<rule.mp||!canUse(rule,id,state,ctx,caster,candidates))continue;
   const action={id:entityId(state.plan.saveId,'field-skill',[state.plan.expeditionId,state.nodeVisitId??id,characterId,skillId]),nodeId:id,characterId,skillId,
    discovered:rule.benefit==='ADJACENT_DISCOVERY'?candidates.slice(0,rule.amount):[]};
   return {action,rule};
  }
 }
 return null;
}
