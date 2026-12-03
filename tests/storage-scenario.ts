import { emptySnapshot, FIXTURE_PROFILE, hashFields, makeRow, PROTOTYPE_PROFILE, StorageFault, type Snapshot } from '../src/storage';
import { entityId } from '../src/kernel/canonical';

export const SAVE_ID='storage-browser-test';
export const START_WALL=1_700_000_000_000;
export const fixtureGenesis=(saveId=SAVE_ID):Snapshot=>{
  const state=emptySnapshot();
  const protagonist=entityId(saveId,'character',['protagonist']);
  state.manifest.push(makeRow('manifest',saveId,'manifest',saveId,{
    saveId,profile:'REFERENCE_ONLY',saveSchemaVersion:'save-schema-v1-rc2',commitVersion:0,
    simCursorMs:0,admittedTargetSimMs:0,trustedWallUtcMs:START_WALL,worldTimeScaleVersion:'world-time-v1',worldSeed:'1'.repeat(64),
    rulesetVersion:'fixture-rules-rc2',contentVersion:'fixture-content-rc2',rngVersion:'xoshiro128ss-v1',
    proficiencyTableVersion:'fixture-t420-v1',canonicalStateHashVersion:'canonical-state-v1',...hashFields(),
    storageMigrationStatus:'READY',nextCommandSequence:1,nextControlSequence:1,nextTimeDecisionOrdinal:1,openTimestamp:null,wpMode:'DISABLED',
  }));
  state.characters.push(makeRow('characters',saveId,'character',protagonist,{
    characterId:protagonist,speciesId:'human',isProtagonist:true,characterLevel:1,currentExp:0,baseAttributes:{STR:5,VIT:5,DEX:5,AGI:5,INT:5,WIS:5},
    unspentAttributePoints:0,innateTalentIds:['kind','patient'],growthSeed:'2'.repeat(64),hpGrowthTrait:{hpTilt10:0},mpGrowthTrait:{mpTiltPct:0},growthRuleVersion:'fixture-growth-v1',lifeState:'ALIVE',
    injuryGrade:'NONE',traumaLoad:0,currentHP:10,currentMP:10,contentVersion:'fixture-content-rc2',
  }));
  const wallet=entityId(saveId,'wallet',['town','gold']);
  state.wallets.push(makeRow('wallets',saveId,'wallet',wallet,{walletId:'town',currencyId:'gold',balanceMinorUnits:50,revision:0}));
  return state;
};
export const requestFor=(id:string,when=START_WALL)=>({intentId:id,intentType:'fixture.command',argsSchemaVersion:'fixture-command-v1',args:{caseId:'case-a',targetId:'town'},receivedWallUtcMs:when});
export const fixtureOptions={profile:FIXTURE_PROFILE} as const;
export const prototypeOptions={
  profile:PROTOTYPE_PROFILE,
  prototype:{
    validateRow: (store:string) => {if(store!=='manifest')throw new StorageFault('INVALID_SCHEMA');},
    validateSnapshot: () => {},
  },
} as const;
export function assertThat(ok:unknown, detail:string):asserts ok {if(!ok)throw new Error(detail);}
export async function fails(fn:()=>Promise<unknown>,code:string):Promise<void>{
  try{await fn();}catch(e){if(e instanceof StorageFault&&e.code===code)return;throw e;}
  throw new Error('Expected '+code);
}
