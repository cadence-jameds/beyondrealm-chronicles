"""Validate local G13 assets and write a machine-readable runtime manifest.
Run from any directory: python3 docs/art-manifest.py (Pillow for decoder).
"""
import hashlib
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from io import BytesIO
from PIL import Image

base = Path(__file__).resolve().parents[1]
root = base / 'public' / 'art'
spec_hash = '2eac03d0f86f86519ec3f029a03d0ed6eef34c98cf3ff981bef79848404affdd'
alt = {
 'brand/compass':'遠征手札羅盤',
 'brand/launcher-192':'遠征手札主畫面圖示',
 'brand/launcher-512':'遠征手札主畫面圖示',
 'locations/town':'石造噴泉、木屋與花籃圍繞的邊境城鎮廣場',
 'locations/mine-entry':'岩壁與林緣間的礦坑入口，洞口前留有舊鐵軌',
 'locations/mine-b1':'暖色礦燈照著外圍木樑礦道',
 'locations/mine-b2':'岩壁間分岔的礦道與鐵軌',
 'locations/mine-b3':'昏靜的舊礦工工作區',
 'locations/mine-b4':'深處岩層與遠方石拱照出的礦廳',
 'locations/lift-broken':'礦井內鬆脫繩索與歪斜木平台',
 'locations/lift-repaired':'修好的礦用木平台、牽引繩及銅製絞盤',
 'locations/recruit':'放有木長椅與遠征圖卷的招募處',
 'locations/shop':'擺放補給籃與木桶的雜貨店',
 'locations/clinic':'窗邊懸掛藥草、放著布卷的診療室',
 'locations/study':'木架、書冊與銅燈圍繞的書房',
 'locations/quests':'存放信件及卷軸的委託窗口',
 'locations/return':'黃昏中通往城鎮的歸路',
 'monsters/cave-rat':'棲在洞穴、耳朵寬大且尾巴細長的礦鼠',
 'monsters/rock-beetle':'背覆岩甲的小型灰褐甲蟲',
 'monsters/cave-bat':'雙翼張開、長著大耳的暗穴蝙蝠',
 'monsters/nest-beetle':'披覆礦紫層甲的礦巢巨甲蟲',
}
alt.update({**{'locations/world-map': '果園、柳林、石造遺跡、渡河與山脊的無字水彩地形底圖', 'locations/meadow': '盛夏果樹與暖黃色草坡', 'locations/willow': '倒映天光的溪流與銀綠老柳', 'locations/ruins': '長滿苔蘚的古老石造遺址', 'locations/ferry': '木渡船繫在河邊石坡與蘆葦之間', 'locations/ridge': '高處裸露的灰岩、山稜和風中野花', 'locations/willow-village': '銀柳遮蔭、帶石井與小屋的垂柳村', 'locations/ferrytown': '有木棧橋、石階和河運市場的渡口鎮'}, **{'monsters/field-hare': '田野野兔', 'monsters/thistle-slime': '薊草史萊姆', 'monsters/crow-scout': '斥候烏鴉', 'monsters/grove-fox': '林間赤狐', 'monsters/sap-sprite': '樹脂精靈', 'monsters/silk-moth': '絲翅蛾', 'monsters/stone-sentry': '石造哨衛', 'monsters/dust-wisp': '浮塵靈', 'monsters/bronze-hound': '青銅獵犬', 'monsters/river-crab': '藍河蟹', 'monsters/reed-serpent': '蘆葦蛇', 'monsters/fog-lantern': '霧燈靈', 'monsters/peak-hawk': '山峰鷹', 'monsters/ice-sprite': '冰晶精靈', 'monsters/shale-goat': '頁岩山羊', 'monsters/hedge-guardian': '樹籬守衛', 'monsters/briar-stag': '荊棘雄鹿', 'monsters/bell-warden': '古鐘守衛', 'monsters/floodback': '洪背巨獸', 'monsters/rime-drake': '霜鱗飛龍'}})
portrait = {
 'hero':'主角',
 'recruit-ren':'仁',
 'recruit-mira':'米拉',
 'recruit-eden':'伊登',
 'recruit-linn':'琳',
 'npc-captain':'遠征隊長',
 'npc-merchant':'雜貨商人',
 'npc-healer':'診療師',
 'npc-mentor':'修練導師',
 'npc-clerk':'委託書記',
}
portrait.update({
 'recruit-ash':'艾許','recruit-iris':'艾莉絲','recruit-rowan':'羅文','recruit-reed':'里德',
 'recruit-amber':'安柏','recruit-sorin':'索林','recruit-tess':'泰絲','recruit-bryn':'布林',
 'npc-willow-elder':'垂柳村長老','npc-willow-healer':'垂柳村醫師','npc-willow-guide':'垂柳村嚮導',
 'npc-ferry-warden':'渡口鎮守衛','npc-ferry-smith':'渡口鎮鐵匠','npc-ferry-mentor':'渡口鎮導師',
})
items = {'ash-spear':'白蠟木長槍','broadblade':'闊刃旅劍','sword':'單手劍','shield':'圓盾','bow':'弓','staff':'法杖','potion':'治療藥水',
'ration':'口糧','bandage':'繃帶','toolkit':'工具箱','copper-ore':'銅礦石','mine-tag':'礦工銘牌','chitin':'甲殼碎片','armor':'布甲'}
items.update({'meadow-herb':'草甸藥草','willow-resin':'柳脂','ruins-sigil':'遺跡徽記','river-pearl':'河珠','ridge-crystal':'山脊晶簇','thorn-spear':'荊木長槍','river-bow':'河灣長弓','bronze-shield':'銅緣護盾','frost-coat':'霜絨護衣','warden-charm':'守門人吊墜'})
nodes = {'mine-entry':['mine.n01'],'mine-b1':['mine.n02','mine.n03'],'mine-b2':['mine.n04','mine.n06','mine.n08'],
'mine-b3':['mine.n05','mine.n07'],'mine-b4':['mine.n10','mine.n11','mine.n12'],
'lift-broken':['mine.n09'],'lift-repaired':['mine.n09']}
nodes.update({r:[f'{r}.n{i:02d}' for i in range(1,8)] for r in ('meadow','willow','ruins','ferry','ridge','orchard','quarry','marsh','observatory')})
defaults = {'brand':['標題','首頁'], 'locations':['城鎮','遠征','地圖','結算'],
'portraits':['招募','名冊','隊形','日誌'], 'monsters':['圖鑑','已遭遇摘要'],
'items':['物品','交易','結算'], 'abilities':['人物','戰術','整備'], 'ui':['UI 狀態與導航']}
atlas = {'town':'town','lift-repaired':'lift','mine-entry':'mine','mine-b1':'mine','mine-b2':'mine',
'mine-b3':'mine','mine-b4':'mine','lift-broken':'mine','recruit':'services','shop':'services',
'clinic':'services','study':'services','quests':'services','return':'services'}
atlas.update({
 'world-map':'world-map','meadow':'region-a','willow':'region-a','ruins':'region-a',
 'ferry':'region-b','ridge':'region-b','willow-village':'towns-v2','ferrytown':'towns-v2',
 **dict.fromkeys(list(portrait)[10:18],'recruits-v2'),
 **dict.fromkeys(list(portrait)[18:24],'npcs-v2'),
 **dict.fromkeys(list("field-hare thistle-slime crow-scout grove-fox sap-sprite silk-moth stone-sentry dust-wisp".split()),'ordinary-a'),
 **dict.fromkeys(list("bronze-hound river-crab reed-serpent fog-lantern peak-hawk ice-sprite shale-goat".split()),'ordinary-b'),
 **dict.fromkeys(list("hedge-guardian briar-stag bell-warden floodback rime-drake".split()),'bosses-v2'),
 **dict.fromkeys(list("meadow-herb willow-resin ruins-sigil river-pearl ridge-crystal".split()),'region-items'),
})
atlas.update({
 **dict.fromkeys('thorn-spear river-bow bronze-shield frost-coat warden-charm'.split(),'gear-v2'),
 **dict.fromkeys('gale-cut river-mend stone-aegis piercing-lunge'.split(),'abilities-v2'),
})
alt.update({'abilities/gale-cut':'疾風切','abilities/river-mend':'溪泉療癒','abilities/stone-aegis':'岩脊結界','abilities/piercing-lunge':'穿刺突步'})
alt.update({
 'locations/ambermill':'夕陽照著琥珀磨坊鎮的水車、木屋與石橋',
 'locations/cloudwatch':'雲海邊的望雲關，山城有石階與藍灰色瞭望塔',
 'locations/orchard':'枝椏低垂、滿載金蘋果的向陽果園',
 'locations/quarry':'回音採石場的露天石階、岩壁、舊吊具和礦車',
 'locations/marsh':'月光倒映在月鏡濕地的淺水與棧道',
 'locations/observatory':'高山上風蝕的古圓頂、星儀和藍紫夜空',
})
portrait.update({'recruit-sela':'薩菈','recruit-ald':'奧德','recruit-neri':'奈莉','recruit-ves':'維絲'})
items.update({
 'plain-sword':'單手劍','wood-spear':'木槍','practice-bow':'練習弓','wicker-shield':'柳編盾',
 'padded-vest':'粗布背心','thread-charm':'編繩護符','tempered-sword':'淬鍊長劍',
 'iron-lance':'鐵脊長槍','wind-bow':'高風長弓','iron-shield':'鐵面盾',
 'layered-coat':'疊甲護衣','amber-amulet':'琥珀護符',
})
atlas.update({
 **dict.fromkeys('ambermill cloudwatch'.split(),'towns-v3'),
 **dict.fromkeys('orchard quarry'.split(),'regions-v3a'),
 **dict.fromkeys('marsh observatory'.split(),'regions-v3b'),
 **dict.fromkeys('recruit-sela recruit-ald recruit-neri recruit-ves'.split(),'recruits-v3'),
 **dict.fromkeys('plain-sword wood-spear practice-bow wicker-shield padded-vest thread-charm'.split(),'gear-v3-early'),
 **dict.fromkeys('tempered-sword iron-lance wind-bow iron-shield layered-coat amber-amulet'.split(),'gear-v3-late'),
})
alt.update({
 'monsters/orchard-bee':'果園蜂','monsters/windfall-mimic':'落果擬態怪','monsters/hedge-jay':'籬間松鴉','monsters/graftkeeper':'接枝守護者',
 'monsters/slate-crab':'板岩蟹','monsters/echo-bat':'回音蝠','monsters/scree-crawler':'岩屑爬獸','monsters/quarry-colossus':'裂岩巨像',
 'monsters/mirror-frog':'鏡水蛙','monsters/bog-wisp':'沼霧靈','monsters/reed-weaver':'蘆編蟲','monsters/moonback':'月紋巨龜',
 'monsters/star-moth':'星斑蛾','monsters/lens-sentry':'透鏡哨衛','monsters/dusk-wisp':'暮色靈','monsters/orrery-keeper':'星軌守衛',
})
atlas.update({
 **dict.fromkeys('orchard-bee windfall-mimic hedge-jay graftkeeper slate-crab echo-bat scree-crawler quarry-colossus'.split(),'beasts-v3a'),
 **dict.fromkeys('mirror-frog bog-wisp reed-weaver moonback star-moth lens-sentry dusk-wisp orrery-keeper'.split(),'beasts-v3b'),
})
items.update({'amber-apple':'琥珀蘋果','echo-slate':'回音板岩','moon-reed':'月光蘆葦','star-fragment':'墜星碎片'})
atlas.update(dict.fromkeys('amber-apple echo-slate moon-reed star-fragment'.split(),'loot-v3'))
# Skills revision: isolated watercolor sprite atlases, with local sources.
atlas.update({
 **dict.fromkeys('creek-jet granite-drill cinder-fan wind-lance iron-breath lookout-eye'.split(),'skill-atlas-elements'),
 **dict.fromkeys('ember-edge reed-familiar hollow-hex stone-softener mirage-veil dawn-ray'.split(),'skill-atlas-arcana'),
 **dict.fromkeys('shelter-vow bridging-light brace-shot broad-cleave low-kick'.split(),'skill-atlas-tactics'),
})
alt.update({
 'abilities/creek-jet':'水澗矢','abilities/granite-drill':'鑿岩術','abilities/cinder-fan':'扇焰術',
 'abilities/wind-lance':'風楔術','abilities/iron-breath':'鋼息','abilities/lookout-eye':'守望之眼',
 'abilities/ember-edge':'火紋附刃','abilities/reed-familiar':'葦燈精','abilities/hollow-hex':'空心咒',
 'abilities/stone-softener':'軟石鍊成','abilities/mirage-veil':'蜃影薄幕','abilities/dawn-ray':'曙光祈擊',
 'abilities/shelter-vow':'庇護之誓','abilities/bridging-light':'橋燈祈禱','abilities/brace-shot':'穩弓射擊',
 'abilities/broad-cleave':'寬刃橫斬','abilities/low-kick':'低踢',
})
binding_file=base/'art-source'/'complete-bindings.json'
complete_bindings=json.loads(binding_file.read_text()) if binding_file.exists() else {}
for asset,binding in complete_bindings.items():
 group,slug=asset.split('.',1)
 if binding.get('name'): alt[f'{group}/{slug}']=binding['name']
 if binding.get('source'): atlas[slug]=binding['source']
rows = []
for f in sorted(root.glob('*/*')):
 if not f.is_file() or f.suffix not in {'.webp','.svg','.png'}:
  continue
 assert re.fullmatch(r'[a-z0-9-]+',f.stem),f
 group=f.parent.name
 key=group+'/'+f.stem
 raw=f.read_bytes()
 if f.suffix=='.svg':
  el=ET.fromstring(raw)
  w,h=map(int,el.attrib['viewBox'].split()[2:])
  mime='image/svg+xml'
  source='專案原創 SVG；紙張色票與墨線依 G13'
  change='SVG 向量製作；本機載入'
 elif f.suffix=='.png':
  im=Image.open(BytesIO(raw)); assert im.format=='PNG'
  im.load(); w,h=im.size; mime='image/png'
  source='專案原創 compass.svg 的本機光柵化版本'
  change='紙色安全外框，可供 PWA 圓角裁切'
 else:
  im=Image.open(BytesIO(raw))
  assert im.format=='WEBP',f
  im.load()
  w,h=im.size
  if group in {'monsters','items','abilities'}:
   assert im.mode=='RGBA' and im.getchannel('A').getextrema()[0]==0,f
  mime='image/webp'
  source=f'專案使用 OpenAI 生成之原創繪本插圖；風格參考取自授權規格包 SHA256 {spec_hash}；來源組：{atlas.get(f.stem,group)}'
  change='來源構圖分切／本機 WebP 最佳化'
  if complete_bindings.get(f'{group}.{f.stem}',{}).get('method')=='catalog-composite':
   source=f'原創水彩符號母圖 {atlas[f.stem]}；依領域、效果、範圍及傳授階段組成之可重製圖示'
   change='共用符號母圖與規則辨識標記；不宣稱每款均為獨立手繪'
 name=alt.get(key) or portrait.get(f.stem) or items.get(f.stem) or ''
 content=re.sub(r'^(recruit|npc)-',r'\1.',f.stem)
 if group=='items':content={'sword':'rust-sword','shield':'wood-shield','bow':'shortbow','armor':'linen-coat'}.get(content,content)
 row={'assetId':f'{group}.{f.stem}', 'contentId':nodes.get(f.stem,content),
 'category':group,'path':'art/'+str(f.relative_to(root)), 'mime':mime,'width':w,'height':h,
 'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),
 'styleVersion':'G13-watercolor-storybook-v1','provenance':source,
 'license':'專案自製／AI 生成，未引用第三方遊戲圖庫、商標或外部字體；本原型可使用與內附。',
 'modifications':change,'alt':name,'decorative':not name,
 'fallback':'art/brand/compass.svg' if group != 'brand' else None, 'usedOn':defaults[group]}
 rows.append(row)
assert len(rows)==len({r['assetId'] for r in rows})
manifest={'version':'v4','assetRoot':'public','sourceSpec':'BRC-GDD-v0.6.1-PROTOTYPE-MASTER','assets':rows}
text=json.dumps(manifest,ensure_ascii=False,indent=2)+'\n'
(base/'docs'/'art-manifest.json').write_text(text,encoding='utf-8')
(root/'asset-manifest.json').write_text(text,encoding='utf-8')
print(f'{len(rows)} assets decoded; {sum(i["bytes"] for i in rows):,} bytes.')

# Explicit v0.2 content/runtime binding gate; requires the generated final atlas set.
if __import__('sys').argv[1:] == ['--verify-v2']:
 required={
  'locations': 'world-map meadow willow ruins ferry ridge willow-village ferrytown',
  'portraits': 'recruit-ash recruit-iris recruit-rowan recruit-reed recruit-amber recruit-sorin recruit-tess recruit-bryn npc-willow-elder npc-willow-healer npc-willow-guide npc-ferry-warden npc-ferry-smith npc-ferry-mentor',
  'monsters': 'field-hare thistle-slime crow-scout grove-fox sap-sprite silk-moth stone-sentry dust-wisp bronze-hound river-crab reed-serpent fog-lantern peak-hawk ice-sprite shale-goat hedge-guardian briar-stag bell-warden floodback rime-drake',
  'items': 'meadow-herb willow-resin ruins-sigil river-pearl ridge-crystal thorn-spear river-bow bronze-shield frost-coat warden-charm',
  'abilities': 'gale-cut river-mend stone-aegis piercing-lunge',
  'ui': 'folio-corner folio-divider route-seal',
 }
 current={i['assetId']:i for i in rows}
 expected={f'{category}.{slug}' for category,names in required.items() for slug in names.split()}
 missing=sorted(expected-current.keys())
 assert not missing, f'Missing v0.2 assets: {missing}'
 for identifier in expected:
  a=current[identifier]
  assert (base/'public'/a['path']).is_file()
  if a['mime']=='image/webp':
   assert (base/'art-source'/f"{atlas[a['assetId'].split('.',1)[1]]}.webp").is_file(), a
 assert len({current[f'locations.{slug}']['sha256'] for slug in required['locations'].split()})==8
 covered={n for row in rows if isinstance(row['contentId'],list) for n in row['contentId'] if n.split('.')[0] not in {'orchard','quarry','marsh','observatory'}}
 assert len(covered)==47, covered
 print(f'v0.2 coverage: {len(expected)}/{len(expected)} required IDs, 8 distinct new location files, {len(covered)} node references.')

if __import__('sys').argv[1:] == ['--verify-v3']:
 required = {
  'locations':'ambermill cloudwatch orchard quarry marsh observatory',
  'portraits':'recruit-sela recruit-ald recruit-neri recruit-ves',
  'items':'plain-sword wood-spear practice-bow wicker-shield padded-vest thread-charm tempered-sword iron-lance wind-bow iron-shield layered-coat amber-amulet amber-apple echo-slate moon-reed star-fragment',
  'monsters':'orchard-bee windfall-mimic hedge-jay graftkeeper slate-crab echo-bat scree-crawler quarry-colossus mirror-frog bog-wisp reed-weaver moonback star-moth lens-sentry dusk-wisp orrery-keeper',
 }
 expected={f'{category}.{slug}' for category,names in required.items() for slug in names.split()}
 current={i['assetId']:i for i in rows}
 assert not (expected-current.keys()), f'Missing v0.3 IDs: {sorted(expected-current.keys())}'
 for key in expected:
  a=current[key]
  assert (base/'public'/a['path']).is_file()
  assert (base/'art-source'/f"{atlas[key.split('.',1)[1]]}.webp").is_file(),a
 assert len({current[key]['sha256'] for key in expected})==len(expected)
 print(f'v0.3 coverage: {len(expected)}/{len(expected)} distinct IDs with separately decoded assets.')

 covered={n for row in rows if isinstance(row['contentId'],list) for n in row['contentId']}
 assert len(covered)==75, covered
 print('v0.3 layout coverage: 75/75 map node art references including 28 new nodes.')

if __import__('sys').argv[1:] == ['--verify-skills']:
 expected={f'abilities.{slug}' for slug,src in atlas.items() if src.startswith('skill-atlas-')}
 assert len(expected)==17
 current={i['assetId']:i for i in rows}
 assert not (expected-current.keys()), f'Missing skill art: {sorted(expected-current.keys())}'
 assert len({current[key]['sha256'] for key in expected})==17
 for key in expected:
  a=current[key]
  assert a['mime']=='image/webp' and (a['width'],a['height'])==(256,256) and a['alt']
  assert (base/'art-source'/f"{atlas[key.split('.',1)[1]]}.webp").is_file(),a
 print('Skills art coverage: 17/17 unique alpha WebP icons and verified original atlases.')

if __import__('sys').argv[1:2] == ['--verify-complete-art']:
 current={i['assetId']:i for i in rows}
 expected={f'items.book-{d}' for d in 'earth water fire wind enhance barrier perception enchant summon curse alchemy illusion explore faith-attack faith-healing faith-support'.split()}
 assert expected <= complete_bindings.keys()
 assert set(complete_bindings) <= current.keys()
 for aid,r in complete_bindings.items():
  a=current[aid]
  assert r['source']=='weapon-held' or (base/'art-source'/f"{r['source']}.webp").is_file(),r
  assert a['mime']=='image/webp' and a['width']==a['height']==256,a
 hashes={current[k]['sha256'] for k in expected}
 assert len(hashes)==16
 composed={k for k,r in complete_bindings.items() if r['method']=='catalog-composite'}
 gear={k for k in complete_bindings if k.startswith('items.')}-expected
 print(f'Complete art coverage: {len(expected)} dedicated books, {len(gear)} dedicated gear/slot icons, {len(composed)} semantic skill WebPs, {len({current[k]["sha256"] for k in composed})} distinct composite hashes.')

 catalog_path=__import__('sys').argv[2:]
 if catalog_path:
  assert len(catalog_path)==1
  skills=json.loads(Path(catalog_path[0]).read_text())
  skill_ids={f'abilities.{i}' for i in skills}
  assert skill_ids<=current.keys(),f'Missing exact skill artwork: {sorted(skill_ids-current.keys())}'
  assert composed<=skill_ids
  assert len(gear)==34
  print(f'Exact runtime skill list: {len(skill_ids)}/{len(skill_ids)} (dedicated {len(skill_ids-composed)}; composites {len(composed)}).')
