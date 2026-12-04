"""Derive v0.4 runtime skill/book/gear images from the project's original watercolor sheets."""
from pathlib import Path
from PIL import Image, ImageDraw
from functools import lru_cache
import argparse,json

source=Path(__file__).resolve().parent
runtime=source.parent/'public'/'art'
book_keys='earth water fire wind enhance barrier perception enchant summon curse alchemy illusion explore faith-attack faith-healing faith-support'.split()
book_tiles={'book-elements':[f'book-{name}' for name in book_keys[:8]],'book-arts':[f'book-{name}' for name in book_keys[8:]]}
book_alt=['地術書','水術書','火術書','風術書','強化術書','結界術書','感知術書','附魔術書','召喚術書','詛咒術書','鍊金術書','幻術書','探索術書','信仰攻擊術書','信仰治癒術書','信仰支援術書']
gear_tiles={
 'gearl1':'reed-edge trail-pike reed-bow stone-blade hide-buckler quilted-jacket opal-bead linen-cap reed-gloves trail-boots'.split(),
 'gearl2':'ford-saber marsh-glaive cypress-bow forge-blade rune-targe quarry-coat river-bead watch-helm dusk-gloves river-boots'.split(),
 'gearl3':'sunken-sabre bronze-halberd cloud-bow oath-blade carved-ward mooncloth-coat star-glass moon-helm star-gauntlets vault-boots'.split(),
 'gear-families':'helm gloves boots amulet'.split(),
}
@lru_cache(maxsize=None)
def image(name): return Image.open(source/f'complete-{name}.webp').convert('RGBA')
def isolate(sheet,slot,cols,aim,threshold=0):
 im=image(sheet); rows=2; w,h=im.size; y,x=divmod(slot,cols)
 cut=7
 im=im.crop((round(x*w/cols)+cut,round(y*h/rows)+cut,round((x+1)*w/cols)-cut,round((y+1)*h/rows)-cut))
 alpha=im.getchannel('A')
 border=sorted([alpha.getpixel(p) for p in [(x,0) for x in range(alpha.width)]+[(x,alpha.height-1) for x in range(alpha.width)]+[(0,y) for y in range(alpha.height)]+[(alpha.width-1,y) for y in range(alpha.height)]])
 # The generated source often leaves a translucent perimeter. Keep subjects soft.
 baseline=max(8, min(123,border[len(border)//2]+12),alpha.getextrema()[0]+1,threshold)
 assert baseline<245,(sheet,slot,baseline)
 im.putalpha(alpha.point(lambda v:max(0,min(255,round((v-baseline)*255/(255-baseline))))))
 box=im.getchannel('A').point(lambda x:255 if x>=112 else 0).getbbox()
 assert box,(sheet,slot)
 x0,y0,x1,y1=box
 im=im.crop((max(0,x0-14),max(0,y0-14),min(im.width,x1+14),min(im.height,y1+14)))
 im.thumbnail((aim,aim),Image.Resampling.LANCZOS)
 return im

def save(im,path):
 work=path.with_suffix('.webp.tmp')
 im.save(work,format='WEBP',quality=86,method=4)
 work.replace(path)
 with Image.open(path) as check:
  check.load()
  assert check.mode=='RGBA' and check.size==(256,256) and check.getchannel('A').getextrema()[0]==0,path

def paint_catalog_items():
 manifest={}
 for atlas,names in {**book_tiles, **gear_tiles}.items():
  if not (source/f'complete-{atlas}.webp').exists(): continue
  cols=4 if atlas in book_tiles else 2 if atlas=='gear-families' else 5
  for i,slug in enumerate(names):
   item=isolate(atlas,i,cols,214)
   icon=Image.new('RGBA',(256,256))
   icon.alpha_composite(item,((256-item.width)//2,(256-item.height)//2))
   save(icon,runtime/'items'/f'{slug}.webp')
   name=book_alt[book_keys.index(slug[5:])] if slug.startswith('book-') else None
   manifest[f'items.{slug}']={'source':f'complete-{atlas}', 'method':'dedicated', **({'name':name} if name else {})}
 return manifest

runes=['#986b44','#437b91','#ac553a','#64816a','#a27239','#596988','#497971','#7d5b96','#7e7337','#865366','#936944','#7b6297','#a86d4f','#967534','#54818d','#73805a']

def category(s):
 if s['domain'].startswith('weapon:'):
  # Martial moves without their own image derive from a real weapon family icon.
  return 'combat'
 return s['domain'].split(':',1)[1] if not s['domain'].startswith('faith:') else s['domain'].replace(':','-')

def perform(s):
 if s['kind'] in ('WARD','HEAL') or s.get('range')=='SELF':return 2
 if s.get('radius',0) or s.get('areaShape'):return 1
 if s['kind']=='EFFECT' or s.get('execution')=='EXPLORATION':return 3
 return 0

def as_rgba(hexadecimal,alpha):
 return tuple(bytes.fromhex(hexadecimal.lstrip('#')))+(alpha,)

def center(im,x,y):
 im.alpha_composite(x,(round(y[0]-x.width/2),round(y[1]-x.height/2)))

def painted_skill(slug,skill):
 key=category(skill)
 idx=book_keys.index(key) if key in book_keys else 0
 color=runes[idx]
 kind=perform(skill)
 if key=='combat':
  alias={'sword_1h':'sword','sword_2h':'broadblade','spear':'ash-spear','bow':'bow','shield':'shield','unarmed':'gloves'}
  motif=Image.open(runtime/'items'/f"{alias.get(skill['domain'].split(':')[-1],'sword')}.webp").convert('RGBA')
  motif.thumbnail((172,172),Image.Resampling.LANCZOS)
  atlas='weapon-held'
 else:
  atlas=f'sigil-{idx//2+1}'
  motif=isolate(atlas,(idx%2)*4+kind,4,166)
 # Every mark below communicates rule content; no random color coding or hidden rarity.
 canvas=Image.new('RGBA',(256,256)); under=ImageDraw.Draw(canvas)
 shade=as_rgba(color,54); ink=as_rgba(color,211)
 target='SELF' if skill.get('range')=='SELF' else skill.get('targetTeam','ENEMY')
 radius=skill.get('radius',0)
 area=skill.get('areaShape','ADJACENT' if radius else 'SINGLE')
 if target=='SELF': under.arc((47,28,206,193),28,302,fill=shade,width=12)
 elif target=='ALLY':under.arc((43,27,211,195),200,344,fill=shade,width=12)
 else:under.arc((44,30,212,201),27,155,fill=shade,width=6)
 if area=='ROW':
  motif=motif.resize((min(184,round(motif.width*1.16)),max(30,round(motif.height*.81))),Image.Resampling.LANCZOS)
 elif area=='COLUMN':
  motif=motif.rotate(38,resample=Image.Resampling.BICUBIC,expand=True)
  motif.thumbnail((162,168),Image.Resampling.LANCZOS)
 elif area=='ALL':
  motif=motif.resize((min(168,round(motif.width*1.1)),min(170,round(motif.height*1.12))),Image.Resampling.LANCZOS)
  under.ellipse((52,39,201,190),outline=as_rgba(color,44),width=5)
 center(canvas,motif,(126,111))
 over=ImageDraw.Draw(canvas)
 # Small scope signature in bottom-center; the mark does not imply additional hits.
 marks={'ROW':[(113,216),(128,216),(143,216)],'COLUMN':[(128,204),(128,216),(128,228)],
        'ALL':[(113,209),(143,209),(113,223),(143,223)],'ADJACENT':[(128,208),(119,221),(137,221)],
        'SINGLE':[(128,216)]}
 for x,y in marks.get(area,marks['SINGLE']):
  over.polygon([(x,y-4),(x+4,y),(x,y+4),(x-4,y)],fill=ink)
 # Tier teaching progression, not a drop quality rating.
 for i in range(skill.get('teachDepth',1)):
  x=i*9+70
  over.ellipse((x-2,219,x+2,223),fill=ink)
 # Auxiliary details represent casting and costs; long bars are longer casts.
 cast=skill.get('castMs',0)
 if cast>0:
  over.arc((106,27,145,59),185,185+min(177,round(cast/18)),fill=as_rgba(color,135),width=3)
 power=skill.get('power',0)
 if power:
  over.arc((62,100,190,195),30,30+min(170,round(power*4.3)), fill=as_rgba(color,103), width=2)
 for i in range(min(4,(skill.get('mp',0)+3)//4)):
  y=77+9*i
  over.line([(208,y+4),(214,y)],fill=as_rgba(color,130),width=2)
 # Combat outcome indicator. Beneficial and harmful changes use opposite strokes.
 effect=(skill.get('onHit') or skill.get('effect') or {}).get('tag','')
 if skill.get('execution')=='EXPLORATION':
  over.line([(179,221),(188,204),(197,221),(207,206)], fill=ink,width=3)
 elif skill.get('cleanse'):
  over.arc((177,201,202,226),27,332,fill=ink,width=3);over.line([(188,221),(205,210)],fill=ink,width=3)
 elif effect:
  downside=any(e in effect for e in ('DOWN','WEAKEN','DELAY','SOFTEN','BREAK'))
  over.line([(186,216),(204,216)],fill=ink,width=3)
  if not downside:over.line([(195,207),(195,225)],fill=ink,width=3)
 elif skill.get('shieldFracture'):
  over.line([(183,205),(189,218),(197,211),(205,224)],fill=ink,width=3)
 if skill.get('eligibility'):
  # Front/mid/back and conditional-target distinctions are aligned with the catalog.
  eye=skill['eligibility']
  outline=as_rgba(color,150)
  r={'FRONT':209,'MID_BACK':223,'LOW_HP':231,'HIGH_HP':223,'CASTER':216,'WARD':229}.get(eye,215)
  over.ellipse((48,r-3,54,r+3),outline=outline,width=2)
 save(canvas,runtime/'abilities'/f'{slug}.webp')
 return {'source':f'complete-{atlas}' if atlas!='weapon-held' else 'weapon-held','method':'catalog-composite',
         'domain':skill['domain'],'mode':skill['kind'],'area':area,'target':target,'effect':effect, 'teachDepth':skill.get('teachDepth',1),
         'appliesTo':'expedition' if skill.get('execution')=='EXPLORATION' else 'combat'}

def main():
 p=argparse.ArgumentParser()
 p.add_argument('--skills',type=Path,help='JSON export of {skills} from src/rules/catalog.ts')
 args=p.parse_args()
 registry=source/'complete-bindings.json'
 prev=json.loads(registry.read_text()) if registry.exists() else {}
 records={**prev,**paint_catalog_items()}
 if args.skills:
  skills=json.loads(args.skills.read_text())
  for slug,s in skills.items():
   aide=f'abilities.{slug}'
   path=runtime/'abilities'/f'{slug}.webp'
   if path.exists() and aide not in prev: continue
   art=category(s)
   if art in book_keys and not (source/f'complete-sigil-{book_keys.index(art)//2+1}.webp').exists(): continue
   records[aide]={'name':s['name'],**painted_skill(slug,s)}
 registry.write_text(json.dumps(records,ensure_ascii=False,indent=2,sort_keys=True)+'\n')
 print(f'{len(records)} generated bindings')
if __name__=='__main__':main()
