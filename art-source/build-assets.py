from PIL import Image
from pathlib import Path

root=Path(__file__).resolve().parents[1] / 'public' / 'art'
tmp=Path(__file__).resolve().parent
def picture(src):
    im=Image.open(tmp/f'{src}.webp')
    im.load()
    return im.convert('RGBA')
def export(im,out,size=None,quality=86,transparent=False):
    p=root/out
    p.parent.mkdir(parents=True,exist_ok=True)
    if size:
        if transparent:
            im.thumbnail(size,Image.Resampling.LANCZOS)
        else:
            im=im.resize(size,Image.Resampling.LANCZOS)
    if not transparent:im=im.convert('RGB')
    temp=p.with_suffix('.webp.tmp')
    im.save(temp,'WEBP',quality=quality,method=4)
    temp.replace(p)
def sheet(src,sub,names,cols,rows,cut=0,target=None,transparent=False):
    im=picture(src); w,h=im.size
    for n,name in enumerate(names):
        y,x=divmod(n,cols)
        crop=im.crop((round(x*w/cols)+cut,round(y*h/rows)+cut,round((x+1)*w/cols)-cut,round((y+1)*h/rows)-cut))
        if transparent and src in {'ordinary-a','ordinary-b','bosses-v2','region-items','gear-v2','abilities-v2','gear-v3-early','gear-v3-late','beasts-v3a','beasts-v3b','loot-v3'}:
            cutoff=62 if src=='ordinary-b' and n<3 else 26 if src=='beasts-v3b' and n==5 else 8
            if src=='beasts-v3a':
                cutoff=(173,160,155,216,190,185,176,205)[n]
            crop.putalpha(crop.getchannel('A').point(lambda a: min(255, max(0, round((a-cutoff)*255/(255-cutoff))))))
        export(crop,f'{sub}/{name}.webp',target,transparent=transparent)
def scene(src,out):
    im=picture(src)
    if im.width>1600:
        im=im.resize((1600,round(im.height*1600/im.width)),Image.Resampling.LANCZOS)
    export(im,out)
if (tmp/'town.webp').exists():scene('town','locations/town.webp')
if (tmp/'lift.webp').exists():scene('lift','locations/lift-repaired.webp')
if (tmp/'mine.webp').exists():
    sheet('mine','locations',['mine-entry','mine-b1','mine-b2','mine-b3','mine-b4','lift-broken'],2,3,3)
if (tmp/'services.webp').exists():
    sheet('services','locations',['recruit','shop','clinic','study','quests','return'],2,3,3)
if (tmp/'portraits.webp').exists():
    sheet('portraits','portraits',['hero','recruit-ren','recruit-mira','recruit-eden','recruit-linn','npc-captain','npc-merchant','npc-healer','npc-mentor','npc-clerk'],5,2,2)
if (tmp/'items.webp').exists():
    sheet('items','items',['sword','shield','bow','staff','potion','ration','bandage','toolkit','copper-ore','mine-tag','chitin','armor'],4,3,1,(256,256),True)
if (tmp/'monsters.webp').exists():
    sheet('monsters','monsters',['cave-rat','rock-beetle','cave-bat','nest-beetle'],2,2,1,(512,512),True)
if (tmp/'rule-icons.webp').exists():
    im=picture('rule-icons')
    w,h=im.size
    for n,name in enumerate(['ash-spear','broadblade','ember','stone-sweep','spring','shell','sword-arc','shield-guard']):
        y,x=divmod(n,4)
        crop=im.crop((round(x*w/4)+1,round(y*h/2)+1,round((x+1)*w/4)-1,round((y+1)*h/2)-1))
        export(crop,f'{"items" if n<2 else "abilities"}/{name}.webp',(256,256),transparent=True)

# v0.2 underlay and expansion atlases.
if (tmp/'world-map.webp').exists():
    scene('world-map','locations/world-map.webp')
for src,names,cols,rows in (
    ('region-a',['meadow','willow','ruins'],1,3),
    ('region-b',['ferry','ridge'],1,2),
    ('towns-v2',['willow-village','ferrytown'],1,2),
    ('recruits-v2',['recruit-ash','recruit-iris','recruit-rowan','recruit-reed','recruit-amber','recruit-sorin','recruit-tess','recruit-bryn'],4,2),
    ('npcs-v2',['npc-willow-elder','npc-willow-healer','npc-willow-guide','npc-ferry-warden','npc-ferry-smith','npc-ferry-mentor'],3,2),
):
    if (tmp/f'{src}.webp').exists():
        sheet(src,'portraits' if src in {'recruits-v2','npcs-v2'} else 'locations',names,cols,rows,4)
for src,category,names,cols,rows,max_size in (
    ('ordinary-a','monsters',['field-hare','thistle-slime','crow-scout','grove-fox','sap-sprite','silk-moth','stone-sentry','dust-wisp'],4,2,440),
    ('ordinary-b','monsters',['bronze-hound','river-crab','reed-serpent','fog-lantern','peak-hawk','ice-sprite','shale-goat'],4,2,440),
    ('bosses-v2','monsters',['hedge-guardian','briar-stag','bell-warden','floodback','rime-drake'],3,2,540),
    ('region-items','items',['meadow-herb','willow-resin','ruins-sigil','river-pearl','ridge-crystal'],5,1,256),
):
    if (tmp/f'{src}.webp').exists():
        sheet(src,category,names,cols,rows,5,(max_size,max_size),True)
for src,category,names,cols,rows in (
    ('gear-v2','items',['thorn-spear','river-bow','bronze-shield','frost-coat','warden-charm'],3,2),
    ('abilities-v2','abilities',['gale-cut','river-mend','stone-aegis','piercing-lunge'],2,2),
):
    if (tmp/f'{src}.webp').exists():
        sheet(src,category,names,cols,rows,5,(256,256),True)

# v0.3 expansion assets retain their own sources; none replace v0.1/v0.2 art.
for src,category,names,cols,rows in (
    ('towns-v3','locations',['ambermill','cloudwatch'],1,2),
    ('regions-v3a','locations',['orchard','quarry'],1,2),
    ('regions-v3b','locations',['marsh','observatory'],1,2),
    ('recruits-v3','portraits',['recruit-sela','recruit-ald','recruit-neri','recruit-ves'],2,2),
):
    if (tmp/f'{src}.webp').exists():
        sheet(src,category,names,cols,rows,4)
for src,names in (
    ('gear-v3-early',['plain-sword','wood-spear','practice-bow','wicker-shield','padded-vest','thread-charm']),
    ('gear-v3-late',['tempered-sword','iron-lance','wind-bow','iron-shield','layered-coat','amber-amulet']),
):
    if (tmp/f'{src}.webp').exists():
        sheet(src,'items',names,3,2,6,(256,256),True)
for src,names in (
    ('beasts-v3a',['orchard-bee','windfall-mimic','hedge-jay','graftkeeper','slate-crab','echo-bat','scree-crawler','quarry-colossus']),
    ('beasts-v3b',['mirror-frog','bog-wisp','reed-weaver','moonback','star-moth','lens-sentry','dusk-wisp','orrery-keeper']),
):
    if (tmp/f'{src}.webp').exists():
        sheet(src,'monsters',names,4,2,5,(460,460),True)

if (tmp/'loot-v3.webp').exists():
    sheet('loot-v3','items',['amber-apple','echo-slate','moon-reed','star-fragment'],2,2,5,(256,256),True)
