import {deriveRng,sampleRange} from '../kernel';
import {skills,type Domain} from '../rules';
import {TOWNS,type TownId} from './world';
import type {MonsterId,RegionId} from '../expedition/types';

export const SKILL_ACCESS_VERSION='adventure-knowledge-v1';
export type KnowledgeSource =
 | {kind:'mentor';towns:readonly TownId[];level:number}
 | {kind:'book';itemId:string;art:string;monster:MonsterId;region:RegionId;level:number;bp:number;note:string}
 | {kind:'future';level:number};

type BookGround={monster:MonsterId;region:RegionId;note:string};
const origins:Readonly<Record<Domain,BookGround>>={
 'weapon:unarmed':{monster:'windfall-mimic',region:'orchard',note:'老磨坊的搬運工把自衛手記夾在果籃底。擬身怪連著果籃一併吞了。'},
 'weapon:sword_1h':{monster:'bronze-hound',region:'ruins',note:'鐘塔的佩劍教官用薄銅片刻招式，小銅犬仍在巡護那些刻片。'},
 'weapon:spear':{monster:'reed-serpent',region:'ferry',note:'落水的巡河槍譜用竹膠封邊，水蛇把它們拖回了蘆根。'},
 'weapon:bow':{monster:'peak-hawk',region:'ridge',note:'風鷹常把獵人的防水手記帶回巢穴。沿獵人舊路找。'},
 'weapon:sword_2h':{monster:'scree-crawler',region:'quarry',note:'採石工的長刃譜刻在折合石板上，經常被碎岩伏行獸叼走。'},
 'weapon:shield':{monster:'stone-sentry',region:'ruins',note:'斷碑守衛仍把護衛手記當成它執勤的命令。'},
 'magic:earth':{monster:'slate-crab',region:'quarry',note:'石匠把成套地紋抄在薄板上；板岩蟹搬走薄板補甲。'},
 'magic:water':{monster:'fog-lantern',region:'ferry',note:'渡人的觀潮抄本在渡船翻覆後失散，霧燈妖拿去當作燈罩。'},
 'magic:fire':{monster:'dust-wisp',region:'ruins',note:'古鐘房失火時，維護鐘爐的耐火書片被靈火捲進了積塵室。'},
 'magic:wind':{monster:'peak-hawk',region:'ridge',note:'山風之術曾刻在巡山人的翼形札上，風鷹以亮札裝飾巢沿。'},
 'magic:enhance':{monster:'shale-goat',region:'ridge',note:'舊棧道的搬運筆記以繩束固定；頁岩羚喜歡嚼繩上的鹽。'},
 'magic:barrier':{monster:'bronze-hound',region:'ruins',note:'銅足獵犬曾護送修鐘師，腹側仍掛著畫有結界的維修板。'},
 'magic:perception':{monster:'reed-weaver',region:'marsh',note:'夜間標樁掛著觀霧小冊，蘆梭蟲把它們拴進了繭。'},
 'magic:enchant':{monster:'scree-crawler',region:'quarry',note:'舊採石場以刀背導墨，伏行獸拿走了刀匠壓紙用的附魔簿。'},
 'magic:summon':{monster:'bog-wisp',region:'marsh',note:'沼霧靈火循舊燈師藏書的氣味聚集，油紙封的召燈法仍未爛。'},
 'magic:curse':{monster:'dusk-wisp',region:'observatory',note:'過去封入星臺鏡背的禁令抄本，如今隨暮光浮靈在廊間出沒。'},
 'magic:alchemy':{monster:'echo-bat',region:'quarry',note:'砂藥師捲起的配比紙被回聲蝠帶到高處築巢，地上只留碎紙。'},
 'magic:illusion':{monster:'lens-sentry',region:'observatory',note:'星臺實驗者用偏光片記下幻象，鏡環守衛仍把它們當作自己的零件。'},
 'magic:explore':{monster:'mirror-frog',region:'marsh',note:'湖面漲潮時，探路員的路簿被鏡沼蛙吞進了嘴袋。'},
 'faith:attack':{monster:'stone-sentry',region:'ruins',note:'古鐘敲響警報前會朗讀守鐘禱文，斷碑守衛至今帶著原刻。'},
 'faith:healing':{monster:'reed-weaver',region:'marsh',note:'渡鎮藥師的急救禱文曾掛在淺灘邊；蘆梭蟲拖走了那些紮布。'},
 'faith:support':{monster:'star-moth',region:'observatory',note:'夜班守望者的祝禱紙沾上星粉，星粉蛾循著亮光聚集。'},
};
const mentorTown:Readonly<Record<Domain,TownId>>={
 'weapon:unarmed':'mossbridge','weapon:sword_1h':'mossbridge','weapon:spear':'ferrytown','weapon:bow':'willow-village','weapon:sword_2h':'ambermill','weapon:shield':'ambermill',
 'magic:earth':'ambermill','magic:water':'ferrytown','magic:fire':'mossbridge','magic:wind':'cloudwatch','magic:enhance':'ambermill','magic:barrier':'mossbridge',
 'magic:perception':'willow-village','magic:enchant':'ferrytown','magic:summon':'willow-village','magic:curse':'cloudwatch','magic:alchemy':'ambermill','magic:illusion':'cloudwatch','magic:explore':'mossbridge',
 'faith:attack':'mossbridge','faith:healing':'willow-village','faith:support':'ferrytown',
};
/** Append-only order from the authored per-domain catalogs. Never reorder released IDs.
 * v0.4 courses stay in their original towns and retain their original requirements. */
const used:Partial<Record<Domain,number>>={};
export const skillAccess:Readonly<Record<string,KnowledgeSource>>=Object.fromEntries(Object.entries(skills).map(([id,s])=>{
 const old=Object.values(TOWNS).filter(t=>t.mentor.includes(id)).map(t=>t.id);
 if(old.length)return [id,{kind:'mentor',towns:old,level:1} satisfies KnowledgeSource];
 const ordinal=used[s.domain]??0; used[s.domain]=ordinal+1;
 if(ordinal===0)return [id,{kind:'mentor',towns:[mentorTown[s.domain]],level:1} satisfies KnowledgeSource];
 if(ordinal<=3)return [id,{kind:'mentor',towns:[mentorTown[s.domain]],level:[1,6,12,20][ordinal]!} satisfies KnowledgeSource];
 if(ordinal<=6){
  const band=[24,34,44][ordinal-4]!;
  return [id,{kind:'book',itemId:'book-'+id,art:'book-'+s.domain.replace(/^magic:/,'').replace(':','-'),...origins[s.domain],level:band,bp:2200-200*(ordinal-4)} satisfies KnowledgeSource];
 }
 return [id,{kind:'future',level:Math.min(95,55+(ordinal-7)*8)} satisfies KnowledgeSource];
}));
export const knowledgeBooks=Object.entries(skillAccess).flatMap(([id,s])=>s.kind==='book'?[{...s,skillId:id}]:[]);
export type KnowledgeBook=typeof knowledgeBooks[number];

/** Independent non-combat RNG domain. One roll per defeated, repeatable encounter. */
export function rollKnowledgeBook(input:{worldSeed:string;saveId:string;occurrenceId:string;region:RegionId;monster:MonsterId}):KnowledgeBook|undefined{
 const pool=knowledgeBooks.filter(b=>b.region===input.region&&b.monster===input.monster);
 if(!pool.length)return undefined;
 const rng=deriveRng(input.worldSeed,input.saveId,input.occurrenceId,SKILL_ACCESS_VERSION);
 const selected=pool[sampleRange(rng,pool.length)]!;
 return sampleRange(rng,10000)<selected.bp?selected:undefined;
}
