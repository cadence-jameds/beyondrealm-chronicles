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
items = {'ash-spear':'白蠟木長槍','broadblade':'闊刃旅劍','sword':'單手劍','shield':'圓盾','bow':'弓','staff':'法杖','potion':'治療藥水',
'ration':'口糧','bandage':'繃帶','toolkit':'工具箱','copper-ore':'銅礦石','mine-tag':'礦工銘牌','chitin':'甲殼碎片','armor':'布甲'}
nodes = {'mine-entry':['mine.n01'],'mine-b1':['mine.n02','mine.n03'],'mine-b2':['mine.n04','mine.n06','mine.n08'],
'mine-b3':['mine.n05','mine.n07'],'mine-b4':['mine.n10','mine.n11','mine.n12'],
'lift-broken':['mine.n09'],'lift-repaired':['mine.n09']}
defaults = {'brand':['標題','首頁'], 'locations':['城鎮','遠征','地圖','結算'],
'portraits':['招募','名冊','隊形','日誌'], 'monsters':['圖鑑','已遭遇摘要'],
'items':['物品','交易','結算'], 'abilities':['人物','戰術','整備'], 'ui':['UI 狀態與導航']}
atlas = {'town':'town','lift-repaired':'lift','mine-entry':'mine','mine-b1':'mine','mine-b2':'mine',
'mine-b3':'mine','mine-b4':'mine','lift-broken':'mine','recruit':'services','shop':'services',
'clinic':'services','study':'services','quests':'services','return':'services'}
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
manifest={'version':'v1','assetRoot':'public','sourceSpec':'BRC-GDD-v0.6.1-PROTOTYPE-MASTER','assets':rows}
text=json.dumps(manifest,ensure_ascii=False,indent=2)+'\n'
(base/'docs'/'art-manifest.json').write_text(text,encoding='utf-8')
(root/'asset-manifest.json').write_text(text,encoding='utf-8')
print(f'{len(rows)} assets decoded; {sum(i["bytes"] for i in rows):,} bytes.')
