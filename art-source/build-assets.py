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
