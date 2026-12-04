import type {NodeId, RegionId} from '../expedition/types';
import type {TownId} from './world';

export const REGION_XP_VERSION = 'region-xp-v1' as const;
export const REGION_PROGRESSION_ORDER = [
  'meadow', 'mine', 'willow', 'orchard', 'quarry', 'ruins', 'ferry', 'ridge', 'marsh', 'observatory',
] as const satisfies readonly RegionId[];

export type RegionProgression = {
  townId: TownId;
  /** Suggested preparation, never a character-level gate or a cap. */
  suggestedLevels: readonly [min: number, max: number];
  /** Non-spoiler local voice; safe for a known region whose interior is unmapped. */
  dispatch: string;
  /** Show these two tips only after the respective witness nodes are known. */
  surveyTip: string;
  guardianTip: string;
  witnessNodeIds: readonly [survey: NodeId, guardian: NodeId];
  turnIn: string;
  materialQuestId: string;
  xp: {
    ordinaryScale: number;
    guardianScale: number;
    firstSurveyPool: number;
    firstGuardianPool: number;
    firstTurnInPool: number;
  };
};

/** New-content candidate. Amounts are integer pools, not per character; retain the existing division. */
export const REGION_PROGRESSION = {
  meadow: {
    townId:'mossbridge', suggestedLevels:[1,6],
    dispatch:'菲伊得在天黑前把藥師的採草路記回手札。先找到能帶路的地標，回來把路說清楚，比逞強闖進荊籬更有用。',
    surveyTip:'從垂草岔徑到野草藥坡能勘查採草點；坡地與薊瓣窪地之間另有可走的一段短路。',
    guardianTip:'田籬守衛會打前列；前排別都放耐力最弱的人。想勘查而非挑戰，先去舊驛瞭望埠。',
    witnessNodeIds:['meadow.n03','meadow.n06'],
    turnIn:'把曬穗藥草交給苔橋鎮的冒險者工會。藥師要拿它處理曬場工人磨破的手，不是把草交到取樣點就好。',
    materialQuestId:'meadow-material', xp:{ordinaryScale:2,guardianScale:1,firstSurveyPool:600,firstGuardianPool:1000,firstTurnInPool:1200},
  },
  mine: {
    townId:'mossbridge', suggestedLevels:[5,14],
    dispatch:'菲伊收的是還能使用的礦道記錄，不是推測坑口有多深。先從外圍留下可辨的記號，再決定是取銅，還是帶工具重開舊路。',
    surveyTip:'三岔路右側通過排水通道可到舊升降梯；完好後才有通往入口營地的雙向捷徑。',
    guardianTip:'巨甲蟲會重擊前列；別把深入巢穴的補給算成返程也夠，舊升降梯沒修好時尤其如此。',
    witnessNodeIds:['mine.n09','mine.n12'],
    turnIn:'把兩份銅礦送進苔橋鎮城庫再交給冒險者工會的菲伊。鎮上要先試料，不會把在途貨物算成交付。',
    materialQuestId:'ore', xp:{ordinaryScale:2,guardianScale:1,firstSurveyPool:1100,firstGuardianPool:1900,firstTurnInPool:2200},
  },
  willow: {
    townId:'willow-village', suggestedLevels:[10,18],
    dispatch:'槐婆想知道採藥人為何從林間早退。請先查清可以折返的樹根與休息處；林地不是非要把守望的動物趕走才算有成果。',
    surveyTip:'年輪環石記下退讓之路。絲蛾暮廊不直接通到鹿庭，挑戰要經年輪環石繞行；只勘查則可轉往枝端木台。',
    guardianTip:'棘角公鹿的衝鋒來得快，沿路的薄絲夜蛾也能從遠處襲擊；別只看最近的威脅。',
    witnessNodeIds:['willow.n04','willow.n06'],
    turnIn:'把垂柳樹脂交給垂柳村冒險者工會的槐婆。棚下的採藥人會用它封籃與止漏。',
    materialQuestId:'willow-material', xp:{ordinaryScale:3,guardianScale:2,firstSurveyPool:1600,firstGuardianPool:2700,firstTurnInPool:3200},
  },
  orchard: {
    townId:'ambermill', suggestedLevels:[14,22],
    dispatch:'磨坊公所要把分揀棚重新用起來，但採果人從蜂籠道進去總得回頭。查一條真的走得到的路，比趕走每一群蜂更重要。',
    surveyTip:'蜂籠道到分揀棚不直通。由落果埡繞行，不要把圖上相近的兩個點當成能穿過去。',
    guardianTip:'接枝守護者在母樹旁；路過果樹取樣和挑戰守護者是兩件事，按這趟目標分配補給。',
    witnessNodeIds:['orchard.n04','orchard.n06'],
    turnIn:'把琥珀蘋果交給琥珀磨坊鎮冒險者工會。果農要分辨落果是路況耽擱，還是母樹本身出了狀況。',
    materialQuestId:'orchard-material', xp:{ordinaryScale:3,guardianScale:2,firstSurveyPool:1800,firstGuardianPool:2900,firstTurnInPool:3500},
  },
  quarry: {
    townId:'ambermill', suggestedLevels:[19,27],
    dispatch:'磨坊的石磨等著配對的板岩。石工把搬運線留在鑿痕裡，請先把走得通的那一段帶回，不要單靠回聲判斷前方有多深。',
    surveyTip:'回聲石槽保留老石工的搬運記號。從階梯碎堆走左線，要經舊裝載場繞至主切割臺。',
    guardianTip:'裂岩巨像堵著主切割臺；若目的是取樣，先調查碎堆或裝載場，不必走進巨像所在的切割區。',
    witnessNodeIds:['quarry.n04','quarry.n06'],
    turnIn:'把回音板岩交給琥珀磨坊鎮冒險者工會，別在回程把能交付的樣品當成一般貨物賣掉。',
    materialQuestId:'quarry-material', xp:{ordinaryScale:3,guardianScale:2,firstSurveyPool:2400,firstGuardianPool:4000,firstTurnInPool:4700},
  },
  ruins: {
    townId:'willow-village', suggestedLevels:[24,32],
    dispatch:'槐婆聽見停用的鐘殿又傳出響聲。她要你把鐘文和守衛徽記帶回核對；先記哪條路能退到開闊處，再往鐘聲近處走。',
    surveyTip:'鐘文石室能辨識銅環徽記。走殘陶回廊的左線，必須先經晨光摩崖才能轉入沉鐘中殿。',
    guardianTip:'古鐘守望者動作較慢，打擊範圍卻大；不要把沉鐘中殿當作可安全停留的地方。',
    witnessNodeIds:['ruins.n04','ruins.n06'],
    turnIn:'把銅鐘印記交給垂柳村冒險者工會，讓村人核對鐘文。',
    materialQuestId:'ruins-material', xp:{ordinaryScale:4,guardianScale:2,firstSurveyPool:3100,firstGuardianPool:5100,firstTurnInPool:6100},
  },
  ferry: {
    townId:'ferrytown', suggestedLevels:[29,37],
    dispatch:'守渡人把手指按在一條舊水痕上：「求你先讀懂石碇，再幫我找渡路。」他要的是能讓空船安全轉回的記錄，不是潭邊打一場就走。',
    surveyTip:'霧燈石碇的水位刻痕是辨路線索，這裡不能直通巨背洄潭，走中線挑戰須繞蘆蛇暗渠。',
    guardianTip:'潮背巨獸在潭邊會橫掃。積水邊的移動比近看時猜的更費時，保留撤離時間。',
    witnessNodeIds:['ferry.n04','ferry.n06'],
    turnIn:'把河心珠交給灰蘆渡鎮冒險者工會，讓守渡人比對不同岸段取回的樣品。',
    materialQuestId:'ferry-material', xp:{ordinaryScale:4,guardianScale:2,firstSurveyPool:3800,firstGuardianPool:6300,firstTurnInPool:7500},
  },
  ridge: {
    townId:'ferrytown', suggestedLevels:[34,42],
    dispatch:'山路回報寫著「到了石屋還能避風」，卻沒有告訴鎮上的人下一段該在哪裡掉頭。替渡鎮補完這段記錄，別為了結晶錯過返城時機。',
    surveyTip:'風雪石屋的手冊記錄避風處。走銀鷹窄道的隊伍需先上三界遠眺臺，才能向霧霜龍穴前進。',
    guardianTip:'霜翼龍獸的寒氣能威脅後列；帶著傷員下山會更慢，別等到營地太遠才決定返程。',
    witnessNodeIds:['ridge.n04','ridge.n06'],
    turnIn:'把冷光晶石交給灰蘆渡鎮冒險者工會。觀潮書房要拿它同石屋遠行記的晶層對照。',
    materialQuestId:'ridge-material', xp:{ordinaryScale:4,guardianScale:3,firstSurveyPool:4500,firstGuardianPool:7200,firstTurnInPool:8600},
  },
  marsh: {
    townId:'cloudwatch', suggestedLevels:[39,47],
    dispatch:'守關人給你兩條標樁的位置：一條是行人踩得到的堤，另一條只在清水倒影裡看來像堤。帶回可讓下一隊照走的路線。',
    surveyTip:'斷堤石板可辨認堤樁，但斷堤不直接通落月浮洲；由白蘆高坵繞行，把額外時間留進計畫。',
    guardianTip:'月紋巨龜在落月浮洲水面下；採蘆葦與靠近浮洲挑戰可以分開，水路折返不可省略。',
    witnessNodeIds:['marsh.n04','marsh.n06'],
    turnIn:'把月光蘆葦交到望雲關冒險者工會。關樓人要比較淺灘與浮洲附近的蘆莖來判讀水位。',
    materialQuestId:'marsh-material', xp:{ordinaryScale:5,guardianScale:3,firstSurveyPool:5400,firstGuardianPool:8700,firstTurnInPool:10300},
  },
  observatory: {
    townId:'cloudwatch', suggestedLevels:[44,50],
    dispatch:'星候書閣還留著一份抄到一半的星圖，缺的不是幾顆星，而是觀測的人當時從哪面鏡子看過去。先讓記錄能互相對上，再探轉輪。',
    surveyTip:'星角量室不能直達穹頂回望臺，走左線先過黃銅鏡廊。若從風鈴懸梯挑戰轉輪，也得先繞回穹頂。',
    guardianTip:'星軌守衛不易貼近；保留能打遠處的手段和可供回城的負重。別把恢復觀測和打倒守衛混成一件事。',
    witnessNodeIds:['observatory.n04','observatory.n06'],
    turnIn:'把墜星碎片送回望雲關冒險者工會。星候書閣要先比對碎片和刻度，才有可靠的星臺紀錄。',
    materialQuestId:'observatory-material', xp:{ordinaryScale:5,guardianScale:3,firstSurveyPool:6000,firstGuardianPool:9900,firstTurnInPool:11700},
  },
} as const satisfies Readonly<Record<RegionId, RegionProgression>>;

/** The caller selects this function only for the pinned new plan; legacy rewards remain untouched. */
export function regionalEncounterPool(region: RegionId, baseExp: number, enemyCount: number, boss: boolean): number {
  if (!Number.isSafeInteger(baseExp) || baseExp < 0 || !Number.isSafeInteger(enemyCount) || enemyCount < 1) {
    throw new RangeError('INVALID_ENCOUNTER_EXP');
  }
  const xp = REGION_PROGRESSION[region].xp;
  const total = baseExp * enemyCount * (boss ? xp.guardianScale : xp.ordinaryScale);
  if (!Number.isSafeInteger(total)) throw new RangeError('ENCOUNTER_EXP_OVERFLOW');
  return total;
}
