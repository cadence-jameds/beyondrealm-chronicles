import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {
  applyProficiency, businessUniqueKey, canonicalBytes, canonicalDecode, compareLogical, deriveEventId, deriveRng, entityId, fromHex, hashTagged, hex, receiptId,
  nextU32, proficiencyCostQ, proficiencyDeltaQ, rngFromDigestPrefix, rngSeedBytes, RNG_VERSION, sampleRange,
  sha256, validatedInvG, type Canonical, type LogicalOrderKey, type Phase, type RngWords,
} from '../src/kernel';
import vector from './kernel-fixtures/canonical_golden_vectors_v1.json';
import rng from './kernel-fixtures/rng_golden_vectors_v1.json';
import idVectors from './kernel-fixtures/id_and_business_key_vectors_rc1.json';
import orderVectors from './kernel-fixtures/logical_order_vectors_rc1.json';
import prof from './kernel-fixtures/proficiency_progress_vectors_v1.json';
import table from './kernel-fixtures/proficiency_fixture_manifest_v1.json';
const roundtrip=(c:unknown)=>canonicalDecode(canonicalBytes(c));
describe('frozen G06 reference assets',()=>{
  it('matches all 8 canonical bytes and state-tagged SHA-256 vectors and all 3 event IDs',()=>{
    for(const {input,canonicalHex,domainSeparatedHash} of vector.canonicalCases){
      const v=input&&typeof input==='object'&&'fixtureType' in input&&input.fixtureType==='BigInt'?BigInt(input.decimal!):input;
      expect(hex(canonicalBytes(v))).toEqual(canonicalHex);
      expect(hashTagged('ISEKAI-STATE-V1',v)).toEqual(domainSeparatedHash);
      expect(hex(canonicalBytes(roundtrip(v)))).toEqual(canonicalHex);
    }
    for(const {input,canonicalHex,eventId} of vector.eventIdCases){
      const a=input as [string,string,number,string];expect(hex(canonicalBytes(a))).toEqual(canonicalHex);
      expect(deriveEventId(...a)).toEqual(eventId);
    }
  });
  it('matches the inherited RC1 permanent ID/business keys and exact tuple sorting',()=>{
    for(const c of idVectors.cases){
      expect(hex(canonicalBytes(c.input))).toBe(c.canonicalHex);
      if(c.domain==='ISEKAI-ENTITY-ID-V1'){
        const [save,ns,parts]=c.input as [string,string,Canonical[]];expect(entityId(save,ns,parts)).toBe(c.expected);
      } else if(c.domain==='ISEKAI-BUSINESS-KEY-V1'||c.domain==='ISEKAI-RECEIPT-ID-V1'){
        const [save,parts]=c.input as [string,Canonical[]];
        const actual=c.domain==='ISEKAI-BUSINESS-KEY-V1'?businessUniqueKey(save,parts):receiptId(save,parts);
        expect(actual).toBe(c.expected);
      } else throw Error('Unknown fixture vector domain');
    }
    const attr=(t:(number|string)[]):LogicalOrderKey=>t[1]===0?
      {simMs:Number(t[0]),lane:0,phase:t[2] as Phase,sourceId:String(t[3]),sourceOrdinal:Number(t[4]),eventId:String(t[5]),effectOrdinal:Number(t[6])}:
      {simMs:Number(t[0]),lane:1,commandSequence:Number(t[2]),effectOrdinal:Number(t[3])};
    for(const c of orderVectors.sortCases)expect([...c.input].sort((a,b)=>compareLogical(attr(a),attr(b)))).toEqual(c.expected);
  });
  it('rejects NFC collisions, unsafe/untyped values, unpaired surrogate and noncanonical wire forms',()=>{
    for(const v of [{é:0,é:1},undefined,NaN,Infinity,0.25,2**53,'\ud800',[,1],new Date(0),new Map()]){
      expect(()=>canonicalBytes(v)).toThrow();
    }
    for(const h of ['ff','0000','030000000231','03000000023031','06000000020400000001620004000000016100']){
      expect(()=>canonicalDecode(fromHex(h))).toThrow();
    }
    expect(roundtrip({'__proto__':null,constructor:4})).toHaveProperty('constructor',4);
    expect(roundtrip({text:'📘\uFEFFé'})).toEqual({text:'📘\uFEFFé'});
  });
  it('matches 500 u32 draws, all checkpoints, 50 resumed draws, and author seed bytes',()=>{
    for(const {worldSeedHex,scope,stableInstanceId,sequenceDomain,initialState,outputsU32,seedInputHex,seedSha256,checkpoints,resumeFrom17} of rng.cases){
      const args=[worldSeedHex,scope,stableInstanceId,sequenceDomain] as const;
      const bytes=rngSeedBytes(...args);expect(hex(bytes)).toBe(seedInputHex);
      expect(hex(sha256(bytes))).toBe(seedSha256);
      const stream=deriveRng(...args);expect(stream.state).toEqual(initialState);
      for(let i=0;i<outputsU32.length;i++){
        expect(nextU32(stream)).toBe(outputsU32[i]);
        const c=checkpoints.find(x=>x.drawCounter===stream.drawCounter);if(c)expect(stream.state).toEqual(c.state);
      }
      const saved={rngVersion:RNG_VERSION, state:[...resumeFrom17.state] as RngWords,drawCounter:resumeFrom17.drawCounter};
      expect(resumeFrom17.expectedNextU32.map(()=>nextU32(saved))).toEqual(resumeFrom17.expectedNextU32);
    }
  });
  it('matches 72 range samples including rejected draws and zero-digest fallback',()=>{
    for(const {n,initialState,trials} of rng.rejectionCases){
      const stream={rngVersion:RNG_VERSION,state:[...initialState] as RngWords,drawCounter:0};
      for(const trial of trials){
        const before=structuredClone(stream);
        expect(trial.draws.map(()=>nextU32(before))).toEqual(trial.draws);
        expect(sampleRange(stream,n)).toBe(trial.result);
        expect(stream.drawCounter).toBe(trial.drawCounter);
        expect(stream.state).toEqual(trial.stateAfter);
      }
    }
    const zero=rng.zeroDigestInjection;
    const s=rngFromDigestPrefix(fromHex(zero.digestPrefixHex));expect(s.state).toEqual(zero.expectedState);
    expect(zero.expectedFirst10.map(()=>nextU32(s))).toEqual(zero.expectedFirst10);
    for(const n of [0,1.1,2**32+1])expect(()=>sampleRange(s,n)).toThrow('INVALID_RNG_RANGE');
  });
  it('uses the locked T420 fixture bytes, caps levels and carries one delta without recomputing',()=>{
    const b=readFileSync(new URL('./kernel-fixtures/proficiency_invG_fixture_T420.u32be',import.meta.url));
    const inv=validatedInvG(b,table.T_max_fixture,table.invGTable.sha256);
    expect(inv.length).toBe(table.invGTable.rowCount);
    expect(table.B_Q.map((_,i)=>proficiencyCostQ(i))).toEqual(table.B_Q);
    for(const c of prof.cases){
      expect(applyProficiency({level:c.levelBefore,progressQ:c.progressBeforeQ},c.deltaQ)).toEqual({level:c.levelAfter,progressQ:c.progressAfterQ});
      if(c.deltaQ!==25000000&&c.levelBefore<20)expect(proficiencyDeltaQ(inv,c.TBefore)).toBe(c.deltaQ);
    }
    expect(()=>proficiencyDeltaQ(inv,421)).toThrow('PROFICIENCY_TABLE_RANGE');
    expect(()=>proficiencyDeltaQ(inv,-1)).toThrow();
    expect(()=>validatedInvG(b,420,'0000')).toThrow();
    expect(()=>applyProficiency({level:20,progressQ:1},0)).toThrow();
    expect(()=>applyProficiency({level:0,progressQ:proficiencyCostQ(0)},0)).toThrow();
    const modifiers=[{modifierPriority:1,modifierId:'a',factorQ:1_500_000},{modifierPriority:2,modifierId:'b',factorQ:500_000}];
    // With micro-progress 1, round first to 2, then to 1. Reversed input must still use stable registered ordering.
    expect(proficiencyDeltaQ([1],0,modifiers.reverse())).toBe(1);
    const safe:Canonical='fixture only';expect(safe).toBe('fixture only');
  });
});
