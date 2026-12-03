/** Additive v0.2 prototype balance. Original mine never uses this table. */
import type {Element,Range,Skill,WeaponDefinition} from './catalog';
import type {FormationMember,TacticRule,TargetSelector} from './combat';

const weapon=(actionName:string,dmg:number,durationMs:number,range:Range,accuracyPPM=0):WeaponDefinition=>
  ({actionName,domain:'weapon:unarmed',range,dmg,durationMs,accuracyPPM});
const spell=(name:string,domain:Skill['domain'],kind:Skill['kind'],range:Range,power:number,mp:number,castMs:number,cooldownMs:number,complement:Partial<Skill>={}):Skill=>
  ({name,domain,kind,range,power,mp,castMs,recoveryMs:450,cooldownMs,retarget:'RESELECT_AT_RESOLVE',...complement});
export const monsterSkills = {
  'spore-puff':spell('刺籽粉塵','magic:earth','MAGIC','SPELL_REMOTE',8,3,1450,3000,{element:'earth'}),
  'root-screen':spell('根鬚護幕','magic:barrier','WARD','SELF',14,3,1600,3600),
  'thin-silk':spell('安息絲雨','faith:healing','HEAL','SPELL_REMOTE',13,4,1500,3000),
  'pollen-ward':spell('樹脂薄障','magic:barrier','WARD','SPELL_REMOTE',12,3,1250,3500),
  'dust-lance':spell('灰燼風針','magic:wind','MAGIC','SPELL_REMOTE',10,3,1250,2800,{element:'wind'}),
  'reed-spit':spell('蘆間水箭','magic:water','MAGIC','SPELL_REMOTE',10,3,1500,2800,{element:'water'}),
  'mist-bloom':spell('霧燈散水','magic:water','MAGIC','SPELL_REMOTE',8,4,1800,3200,{element:'water',radius:1}),
  'cold-spark':spell('雪光震盪','magic:water','MAGIC','SPELL_REMOTE',13,3,1450,2800,{element:'water'}),
  'hedge-rake':spell('籬壁橫掃','weapon:unarmed','PHYSICAL','MELEE_REACH',17,4,2600,3700,{radius:1,retarget:'NONE'}),
  'sap-renewal':spell('鹿角回春','faith:healing','HEAL','SELF',24,6,2100,7200,{retarget:'NONE'}),
  'bronze-bell':spell('銅鐘護殼','magic:barrier','WARD','SELF',26,5,1950,6200,{retarget:'NONE'}),
  'undertow':spell('漫堤回流','magic:water','MAGIC','SPELL_REMOTE',17,6,2600,4700,{element:'water',radius:1,retarget:'NONE'}),
  'rime-breath':spell('霜龍吐息','magic:water','MAGIC','SPELL_REMOTE',25,7,3300,7000,{element:'water',retarget:'RESELECT_AT_RESOLVE'}),
  // v0.3 prototype enemies reuse G05 action, cost, targeting and damage contracts.
  'orchard-seedline':spell('接枝籽雨','magic:earth','MAGIC','SPELL_REMOTE',10,5,2250,4900,{element:'earth',radius:2,areaShape:'COLUMN',retarget:'NONE'}),
  'quarry-strike':spell('石脊壓頂','weapon:unarmed','PHYSICAL','MELEE_REACH',16,4,3000,5200,{radius:1,areaShape:'COLUMN',retarget:'NONE'}),
  'lunar-echo':spell('月紋反潮','magic:water','MAGIC','SPELL_REMOTE',14,5,1950,4800,{element:'water',radius:1,retarget:'RESELECT_AT_RESOLVE'}),
  'moon-reflection':spell('月幕護身','magic:barrier','WARD','SELF',24,7,1550,8100,{retarget:'NONE'}),
  'orrery-orbit':spell('星軌風鏡','magic:wind','MAGIC','SPELL_REMOTE',18,6,2400,4100,{element:'wind',radius:2,areaShape:'COLUMN',retarget:'NONE'}),
  'orrery-collapse':spell('落星聚焦','magic:earth','MAGIC','SPELL_REMOTE',23,7,2900,5900,{element:'earth',retarget:'RESELECT_AT_RESOLVE'}),
} as const;
export type MonsterSkillId=keyof typeof monsterSkills;
type Behavior=Pick<FormationMember,'naturalAttack'|'naturalArmor'|'naturalTarget'|'tactics'|'enemySkillIds'>;
export type EnemyProfile={kind:'normal'|'boss';element:Element;recommendedMP:number;hint:string;behavior:Behavior};
type Config={armor?:number;mdef?:number;target?:TargetSelector;mp?:number;kind?:EnemyProfile['kind'];tactics?:readonly TacticRule[]};
function profile(element:Element,attack:WeaponDefinition,hint:string,config:Config={}):EnemyProfile{
  const tactics=config.tactics??[];
  return {kind:config.kind??'normal',element,recommendedMP:config.mp??0,hint,behavior:{
    naturalAttack:attack, ...(config.target?{naturalTarget:config.target}:{}),
    ...(config.armor!==undefined||config.mdef!==undefined?{naturalArmor:{armor:config.armor??0,mdef:config.mdef??0}}:{}),
    tactics, enemySkillIds:tactics.map(t=>t.skillId).filter((id):id is MonsterSkillId=>Object.hasOwn(monsterSkills,id))
  }};
}
const selfBelow=(value:number)=>[{kind:'SELF_HP_BELOW',value}] as const;
const allyBelow=(value:number)=>[{kind:'ALLY_HP_BELOW',value}] as const;
const enemiesAtLeast=(value:number)=>[{kind:'ENEMY_COUNT_AT_LEAST',value}] as const;
export const enemyProfiles = {
  'field-hare': profile('neutral',weapon('疾躍踢',5,1050,'MELEE_ADJACENT',30_000),'速度快、只打得到附近前排；帶耐打隊員頂住即可。'),
  'thistle-slime': profile('earth',weapon('黏泥拍擊',6,2100,'MELEE_ADJACENT'),'蓄力時會噴出刺籽；風系能剋牠的地屬性。',{mp:6,armor:5,tactics:[{skillId:'spore-puff',target:'LOWEST_HP'}]}),
  'crow-scout': profile('wind',weapon('俯衝啄擊',7,1850,'RANGED',25_000),'不受前排限制，常找後排成員；後排不要只帶脆弱旅人。',{target:'DEEPEST'}),
  'hedge-guardian': profile('earth',weapon('盤根撞擊',11,1900,'MELEE_REACH'),'會掃向近處兩排並波及站得太密的隊員。把脆弱隊員放後排，前中排不要擠在一起。',{kind:'boss',mp:16,armor:12,tactics:[{skillId:'hedge-rake',target:'CLOSEST',conditions:enemiesAtLeast(2)}]}),
  'grove-fox': profile('wind',weapon('側撲利爪',9,1350,'MELEE_ADJACENT',30_000),'優先撲擊射程內生命比例最低的成員，及早設好自動治療。',{target:'LOWEST_HP'}),
  'sap-sprite': profile('water',weapon('樹脂鞭',7,1900,'MELEE_REACH'),'先為同伴添上樹脂結界；若法術耗盡便改用中距攻擊。',{mp:9,tactics:[{skillId:'pollen-ward',target:'LOWEST_HP'}]}),
  'silk-moth': profile('wind',weapon('鱗粉振翅',6,2500,'RANGED'),'同伴血量偏低時會治療；不要把傷害平均分給整群。',{mp:12,tactics:[{skillId:'thin-silk',target:'LOWEST_HP',conditions:allyBelow(55)}]}),
  'briar-stag': profile('wind',weapon('穿林角刺',15,1750,'MELEE_REACH',25_000),'血量低於一半時會蓄力回春。集中輸出能減少回春拖延，火系對牠有利。',{kind:'boss',mp:18,tactics:[{skillId:'sap-renewal',target:'LOWEST_HP',conditions:selfBelow(50)}]}),
  'stone-sentry': profile('earth',weapon('沉石敲擊',16,2900,'MELEE_ADJACENT',-35_000),'厚重石身減少物理傷害，步伐較慢，可從中後排用風系攻擊。',{armor:25}),
  'dust-wisp': profile('wind',weapon('灰塵彈',8,1800,'RANGED'),'風針專挑生命比例最低的成員，也有較高法抗。',{mp:9,mdef:14,tactics:[{skillId:'dust-lance',target:'LOWEST_HP'}],target:'LOWEST_HP'}),
  'bronze-hound': profile('earth',weapon('銅牙追咬',13,1400,'MELEE_REACH',40_000),'比石衛更快，能咬到中排；用真正的後排而非把脆弱角色放在中排。',{armor:9}),
  'bell-warden': profile('earth',weapon('鐘錘重擊',20,2850,'MELEE_REACH',-15_000),'開戰敲鐘護殼，結界吸收後還有物理護甲。風系魔法可剋制，留意結界破除後的輸出窗口。',{kind:'boss',mp:15,armor:28,mdef:5,tactics:[{skillId:'bronze-bell',target:'FIRST'}]}),
  'river-crab': profile('water',weapon('夾足斷擊',13,2700,'MELEE_ADJACENT'),'硬殼較耐物理攻擊，只能夾前排。土系法術對牠有利。',{armor:24}),
  'reed-serpent': profile('water',weapon('穿蘆咬擊',11,1450,'MELEE_REACH'),'中排也有可能遭咬；偶爾射水箭追打較深的位置。',{mp:6,tactics:[{skillId:'reed-spit',target:'DEEPEST'}]}),
  'fog-lantern': profile('water',weapon('霧中微芒',8,2250,'RANGED'),'霧燈會對後排擴散水霧，隔開隊伍可少傷到一人。',{mp:12,mdef:8,tactics:[{skillId:'mist-bloom',target:'DEEPEST',conditions:enemiesAtLeast(2)}]}),
  'floodback': profile('water',weapon('濁流長尾',18,2150,'MELEE_REACH'),'回流以後排為中心並濺到相鄰格；將後排分散，讓土系在安全處輸出。',{kind:'boss',mp:24,armor:10,tactics:[{skillId:'undertow',target:'DEEPEST'}]}),
  'peak-hawk': profile('wind',weapon('稜線俯擊',13,1700,'RANGED',50_000),'從高空攻擊後排、命中較高。前排不能替後排提供無條件遮蔽。',{target:'DEEPEST'}),
  'ice-sprite': profile('water',weapon('碎冰投射',10,1700,'RANGED'),'雪光震盪挑選最虛弱隊員，備妥急救、治療與結界。',{mp:12,mdef:9,tactics:[{skillId:'cold-spark',target:'LOWEST_HP'}]}),
  'shale-goat': profile('earth',weapon('頁岩頂撞',17,1950,'MELEE_REACH'),'受傷才長出護幕，之後繼續衝撞；中排不是安全區。',{mp:6,armor:11,tactics:[{skillId:'root-screen',target:'FIRST',conditions:selfBelow(55)}]}),
  'rime-drake': profile('water',weapon('霜爪拍擊',20,2050,'MELEE_REACH'),'霜龍吐息蓄力較長、只集中打生命比例最低的角色。治療優先護住傷者；普通盾牌不擋法術。',{kind:'boss',mp:28,mdef:11,tactics:[{skillId:'rime-breath',target:'LOWEST_HP'}]}),
  'orchard-bee': profile('wind',weapon('花間急刺',5,1100,'MELEE_ADJACENT',22_000),'只刺得到附近前排，但出手快；讓能扛傷的隊員站前方。'),
  'windfall-mimic': profile('earth',weapon('落果顎壓',7,2150,'MELEE_ADJACENT'),'遇攻先撐根鬚護幕，撐完才撲咬。風系剋地屬。',{mp:6,tactics:[{skillId:'root-screen',target:'FIRST'}]}),
  'hedge-jay': profile('wind',weapon('高籬投果',6,1850,'RANGED',15_000),'跨過前排拋果，優先找站得最深的隊員。',{target:'DEEPEST'}),
  'graftkeeper': profile('earth',weapon('枝幹打擊',10,2050,'MELEE_REACH'),'籽雨順同一縱列落下；左右分列可減少波及。風屬法術可壓制接枝守衛。',{kind:'boss',mp:15,armor:6,tactics:[{skillId:'orchard-seedline',target:'DEEPEST'}]}),
  'slate-crab': profile('earth',weapon('石鉗側擊',10,2550,'MELEE_ADJACENT',-20_000),'鉗擊較慢、硬殼耐物理，前排以外可安心輸出。',{armor:18}),
  'echo-bat': profile('wind',weapon('迴音振翅',8,1600,'RANGED'),'風針優先攻擊剩餘生命比例最低的成員；若魔力耗盡，改從遠處拍翅。',{mp:8,tactics:[{skillId:'dust-lance',target:'LOWEST_HP'}]}),
  'scree-crawler': profile('earth',weapon('碎石滾撞',11,1750,'MELEE_REACH',10_000),'能衝擊到中排，未配置後排的脆皮會較吃虧。',{armor:6}),
  'quarry-colossus': profile('earth',weapon('礦肩重撞',15,2400,'MELEE_REACH',-15_000),'蓄力後沿著縱列壓下石脊，可能打到同列中排；厚甲可用風系克制。',{kind:'boss',mp:8,armor:24,tactics:[{skillId:'quarry-strike',target:'LOWEST_HP'}]}),
  'mirror-frog': profile('water',weapon('倒影舌鞭',12,1700,'MELEE_REACH'),'受傷後使用樹脂薄障替自己或低血同伴擋傷；土屬法術可剋。',{mp:12,mdef:6,tactics:[{skillId:'pollen-ward',target:'LOWEST_HP',conditions:allyBelow(60)}]}),
  'bog-wisp': profile('water',weapon('沼光濺射',10,1800,'RANGED'),'在後排位置凝聚水霧，隊友貼得太近會同時受傷。',{mp:10,mdef:10,tactics:[{skillId:'mist-bloom',target:'DEEPEST',conditions:enemiesAtLeast(2)}]}),
  'reed-weaver': profile('wind',weapon('織葦細刺',11,1900,'RANGED'),'同伴生命剩半數時先織絲治療；集中攻擊較能打斷治療節奏。',{mp:12,tactics:[{skillId:'thin-silk',target:'LOWEST_HP',conditions:allyBelow(50)}]}),
  'moonback': profile('water',weapon('背甲掃葦',16,2100,'MELEE_REACH'),'反潮先瞄準最虛弱隊員，再波及相鄰格；低於四成血會先撐起結界。分散隊伍並備妥土系攻擊。',{kind:'boss',mp:24,armor:14,mdef:8,tactics:[{skillId:'moon-reflection',target:'FIRST',conditions:selfBelow(40)},{skillId:'lunar-echo',target:'LOWEST_HP'}]}),
  'star-moth': profile('wind',weapon('星翼飄塵',11,1790,'RANGED',45_000),'較容易打中後排，若同伴重傷則改為織絲治療。',{target:'DEEPEST',mp:12,tactics:[{skillId:'thin-silk',target:'LOWEST_HP',conditions:allyBelow(45)}]}),
  'lens-sentry': profile('earth',weapon('稜鏡推擊',15,2250,'MELEE_REACH'),'石身減傷，移動慢；先用樹脂薄障支援同伴，消耗完才改用推擊。',{mp:12,armor:18,mdef:8,tactics:[{skillId:'pollen-ward',target:'CLOSEST'}]}),
  'dusk-wisp': profile('wind',weapon('暮影牽引',12,1860,'RANGED'),'對低血隊員射風針，普通盾牌不擋；注意魔防與回復。',{mp:15,mdef:12,tactics:[{skillId:'dust-lance',target:'LOWEST_HP'}],target:'LOWEST_HP'}),
  'orrery-keeper': profile('wind',weapon('儀軌重掃',18,2200,'MELEE_REACH'),'平時沿後排所在縱列擴散風鏡；守衛生命低於四成會改以落星打最弱隊員。注意前後階段可用的元素及低血保護。',{kind:'boss',mp:32,armor:16,mdef:12,tactics:[{skillId:'orrery-collapse',target:'LOWEST_HP',conditions:selfBelow(40)},{skillId:'orrery-orbit',target:'DEEPEST'}]}),
} as const satisfies Record<string,EnemyProfile>;
export type ExpandedEnemyId=keyof typeof enemyProfiles;
