import type {Skill,SkillEffect} from './catalog';

/** Additive combat content. All timing values are in simulation milliseconds, not host wall time. */
export const SKILL_CONTENT_VERSION='br-prototype-combat-skills-v1';
const base=(name:string,domain:Skill['domain'],summary:string,kind:Skill['kind'],mp:number,power:number,castMs:number,recoveryMs:number,cooldownMs:number):Skill=>
  ({name,domain,summary,kind,mp,power,castMs,recoveryMs,cooldownMs,range:'SPELL_REMOTE',retarget:'RESELECT_AT_RESOLVE'});
const magic=(name:string,domain:Skill['domain'],summary:string,mp:number,power:number,castMs:number,recoveryMs:number,cooldownMs:number,element:Skill['element'], extra:Partial<Skill>={}):Skill=>
  ({...base(name,domain,summary,'MAGIC',mp,power,castMs,recoveryMs,cooldownMs),...(element?{element}:{}),...extra});
const effect=(name:string,domain:Skill['domain'],summary:string,mp:number,castMs:number,recoveryMs:number,cooldownMs:number,payload:SkillEffect,extra:Partial<Skill>={}):Skill=>
  ({...base(name,domain,summary,'EFFECT',mp,0,castMs,recoveryMs,cooldownMs),effect:payload,...extra});
export const expandedSkills = {
  'creek-jet':magic('水澗矢','magic:water','水屬性快速單體；剋火，被地剋。',3,11,1000,450,1600,'water'),
  'granite-drill':magic('鑿岩術','magic:earth','地屬性重擊一名敵人，蓄力較長。',6,24,2450,650,3000,'earth'),
  'cinder-fan':magic('扇焰術','magic:fire','火焰波及目標與相鄰敵人；一次施放只計一次熟練。',7,14,2050,500,3500,'fire',{radius:1,retarget:'NONE'}),
  'wind-lance':magic('風楔術','magic:wind','風屬性集中打擊，不像疾風切會波及同列。',5,21,1600,500,2700,'wind'),
  'iron-breath':effect('鋼息','magic:enhance','自身物理防禦 +14，維持 6 模擬秒；不可疊加。',4,1000,400,6600,{tag:'DEF_UP',amount:14,durationMs:6000},{range:'SELF'}),
  'lookout-eye':effect('守望之眼','magic:perception','自身感知動向，物理命中率 +12 個百分點（仍受上限），維持 5 模擬秒；不揭露未發現情報。',3,950,400,5500,{tag:'AIM',amount:120_000,durationMs:5000},{range:'SELF'}),
  'ember-edge':effect('火紋附刃','magic:enchant','讓自己的武器物理傷害暫時帶火屬性，維持 7 模擬秒；需要武器和流火知識。',5,1400,450,7600,{tag:'ENCHANT',element:'fire',durationMs:7000},{range:'SELF',prior:'ember'}),
  'reed-familiar':effect('葦燈精','magic:summon','召來短暫守護靈，6 模擬秒內吸收該隊員下一次命中的最多 12 傷害，不新增隊員或欄位。',5,1550,450,6500,{tag:'FAMILIAR',amount:12,durationMs:6000}),
  'hollow-hex':effect('空心咒','magic:curse','壓低仍有魔力的敵人法術攻擊輸出 25%，維持 6 模擬秒；不影響物理。',4,1250,450,6800,{tag:'MAGIC_WEAKEN',amount:250, durationMs:6000}),
  'stone-softener':effect('軟石鍊成','magic:alchemy','暫時軟化怪物天然甲殼，削弱其中最多 14 點物防，維持 6 模擬秒；不製造或消耗永久物品。',4,1300,450,6800,{tag:'ARMOR_SOFTEN',amount:14,durationMs:6000}),
  'mirage-veil':effect('蜃影薄幕','magic:illusion','使瞄準該隊員的物理攻擊少 14 個百分點命中，維持 5 模擬秒；不另加閃避抽樣。',4,1200,400,5800,{tag:'VEIL',amount:140_000,durationMs:5000}),
  'dawn-ray':magic('曙光祈擊','faith:attack','中性信仰攻擊；先削去目標現有結界最多 10 點，才按同一傷害管線結算。',6,17,1750,450,3200,'neutral',{shieldFracture:10}),
  'shelter-vow':effect('庇護之誓','faith:support','替一位隊員增加魔防 18 點，維持 7 模擬秒；不可疊加。',5,1300,400,7600,{tag:'MDEF_UP',amount:18,durationMs:7000}),
  'bridging-light':{...base('橋燈祈禱','faith:healing','謙和的單體治療，並短暫加 8 點物防；須先學泉之祈禱。','HEAL',6,13,1500,450,4000),prior:'spring',effect:{tag:'DEF_UP',amount:8,durationMs:3500}},
  'brace-shot':{...base('穩弓射擊','weapon:bow','以較長瞄準時間換取 +12 個百分點命中；須持弓與弓熟練 Lv.1。','PHYSICAL',2,17,2600,450,3000),range:'RANGED',weapon:'weapon:bow',minDomain:1,accuracyPPM:120_000},
  'broad-cleave':{...base('寬刃橫斬','weapon:sword_2h','前排揮掃相鄰目標，一次計一次熟練；須持雙手劍與其熟練 Lv.1。','PHYSICAL',3,18,2600,650,3500),range:'MELEE_ADJACENT',weapon:'weapon:sword_2h',minDomain:1,radius:1,retarget:'NONE'},
  'low-kick':{...base('低踢','weapon:unarmed','主手無武器時可用；命中會使目標暫失 7 點物防。','PHYSICAL',1,8,1350,350,2600),range:'MELEE_ADJACENT',weapon:'weapon:unarmed',onHit:{tag:'DEF_DOWN',amount:7,durationMs:4000}},
} as const satisfies Record<string,Skill>;
