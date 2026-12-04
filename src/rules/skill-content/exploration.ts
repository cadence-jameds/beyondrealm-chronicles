import type {Domain, Skill} from '../catalog';

export type FieldTrigger='ENTRY'|'JUNCTION'|'RESOURCE'|'HAZARD'|'REST'|'MECHANISM'|'BELL'|'LOOKOUT';
export type FieldBenefit='CLUE'|'ADJACENT_DISCOVERY'|'EXTRA_RESOURCE'|'HP'|'MP'|'SHORTER_WORK';
export type FieldRule={id:string;name:string;domain:Domain;trigger:FieldTrigger;benefit:FieldBenefit;amount:number;mp:number;seconds:number;depth:1|2|3;summary:string};
const defs:readonly FieldRule[]=[
 {id:'waylight',name:'旅路引光',domain:'magic:explore',trigger:'ENTRY',benefit:'ADJACENT_DISCOVERY',amount:1,mp:2,seconds:18,depth:1,summary:'在入口辨認一個相鄰路標；只標出位置，不算走過或勘查。'},
 {id:'trace-reading',name:'足跡辨識',domain:'magic:explore',trigger:'JUNCTION',benefit:'CLUE',amount:1,mp:2,seconds:20,depth:1,summary:'在岔路辨識獸蹤，確定當地線索。'},
 {id:'ground-listen',name:'地脈聆聽',domain:'magic:explore',trigger:'RESOURCE',benefit:'EXTRA_RESOURCE',amount:1,mp:3,seconds:28,depth:1,summary:'在淺層資源點多找到一份在地資源；仍計入背包承重。'},
 {id:'amber-sieve',name:'琥珀篩光',domain:'magic:explore',trigger:'RESOURCE',benefit:'EXTRA_RESOURCE',amount:2,mp:6,seconds:55,depth:2,summary:'在淺層資源點花更多時間篩出兩份素材；與其他採集法術不在同次勘查疊加。'},
 {id:'warm-camp',name:'暖焰喘息',domain:'magic:explore',trigger:'REST',benefit:'HP',amount:12,mp:4,seconds:40,depth:1,summary:'於可休整地點回復施法者 12 點生命；無法治癒傷勢或復活。'},
 {id:'dew-renewal',name:'晨露回息',domain:'magic:explore',trigger:'LOOKOUT',benefit:'MP',amount:8,mp:3,seconds:48,depth:2,summary:'在瞭望處凝聚水氣，為施法者回復 8 點法力；本趟限一次。'},
 {id:'brace-timbers',name:'石手固梁',domain:'magic:explore',trigger:'MECHANISM',benefit:'SHORTER_WORK',amount:60000,mp:4,seconds:25,depth:1,summary:'加固坍塌處的橫梁，縮短清障；徒手仍只能辨認繞道。'},
 {id:'lubricate-gears',name:'霧潤齒輪',domain:'magic:explore',trigger:'MECHANISM',benefit:'SHORTER_WORK',amount:90000,mp:5,seconds:32,depth:2,summary:'讓舊升降機作業縮短最多 90 秒；修理資格仍須工具或懂機械的夥伴。'},
 {id:'quiet-bell',name:'靜鐘氣幕',domain:'magic:explore',trigger:'BELL',benefit:'SHORTER_WORK',amount:75000,mp:5,seconds:30,depth:2,summary:'用氣幕壓住古鐘，縮短工具檢查；沒有工具不能打開鐘匣。'},
 {id:'mirror-recon',name:'鏡霧遠眺',domain:'magic:explore',trigger:'LOOKOUT',benefit:'ADJACENT_DISCOVERY',amount:2,mp:5,seconds:35,depth:2,summary:'在瞭望點標出最多兩個相鄰路標；不會顯示未走的戰鬥結果。'},
 {id:'resonance-mark',name:'共鳴烙印',domain:'magic:explore',trigger:'HAZARD',benefit:'CLUE',amount:1,mp:5,seconds:34,depth:3,summary:'在守衛前的危險區辨識古老印記，留下線索；不會消除守衛或開門。'},
];
export const fieldSkillRules:Readonly<Record<string,FieldRule>>=Object.freeze(Object.fromEntries(defs.map(s=>[s.id,s])));
export const explorationSkills:Readonly<Record<string,Skill>>=Object.freeze(Object.fromEntries(defs.map(s=>[s.id,{
 name:s.name,domain:s.domain,kind:'EFFECT',range:'SELF',mp:s.mp,power:0,castMs:s.seconds*1000,recoveryMs:1000,cooldownMs:1000,
 retarget:'NONE',summary:s.summary,execution:'EXPLORATION',teachDepth:s.depth,
} satisfies Skill])));
