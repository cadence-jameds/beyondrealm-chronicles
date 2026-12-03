"""Render an offline contact sheet (not gameplay evidence). Requires Pillow + FFmpeg (librsvg decoder)."""
import io,json,subprocess
from collections import defaultdict
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageOps
base=Path(__file__).resolve().parents[1]
groups=defaultdict(list)
for asset in json.loads((base/'docs/art-manifest.json').read_text())['assets']:
 groups[asset['category']].append(asset)
font=lambda n,b=False: ImageFont.truetype(f'DejaVuSerif{"-Bold" if b else ""}.ttf',n)
sizes={'brand':(1,138,92),'locations':(7,219,106),'portraits':(10,149,126),'monsters':(4,215,125),'items':(10,149,88),'abilities':(10,149,77),'ui':(10,149,58)}
groups_order=['brand','locations','portraits','monsters','items','abilities','ui']
name={'brand':'Brand','locations':'Town · Services · Mine','portraits':'People',
'monsters':'Field Guide','items':'Inventory','abilities':'Skills · Attributes · Learning','ui':'Status · Navigation'}
W=1600
H=76+sum(38+((len(groups[g])+sizes[g][0]-1)//sizes[g][0])*(sizes[g][2]+25) for g in groups_order)+24
out=Image.new('RGB',(W,H),'#f6ebd8'); draw=ImageDraw.Draw(out)
draw.text((26,15),'Beyondrealm Chronicles',font=font(32,True),fill='#3c2c24')
draw.text((27,55),'G13 production art · Offline asset contact sheet (not game UI)',font=font(15),fill='#685243')
y=83
for group in groups_order:
 cols,w,h=sizes[group]
 draw.text((25,y),name[group],font=font(16,True),fill='#644432');y+=26
 for i,asset in enumerate(groups[group]):
  row,col=divmod(i,cols); x=25+col*(w+3); yy=y+row*(h+25)
  p=base/'public'/asset['path']
  if p.suffix=='.svg':
   raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(p),'-frames:v','1','-f','image2pipe','-vcodec','png','-'])
   im=Image.open(io.BytesIO(raw)).convert('RGBA')
  else:
   im=Image.open(p).convert('RGBA')
  draw.rounded_rectangle((x,yy,x+w,yy+h+20),radius=7,fill='#fff8ea',outline='#ccb088')
  if group in {'locations','portraits'}:
   im=ImageOps.fit(im,(w-6,h-3),method=Image.Resampling.LANCZOS)
  else:
   im.thumbnail((w-10,h-7),Image.Resampling.LANCZOS)
  out.paste(im,(x+(w-im.width)//2,yy+(h-im.height)//2),im)
  draw.text((x+5,yy+h+3),p.stem,font=font(12),fill='#685243')
 y+=((len(groups[group])+cols-1)//cols)*(h+25)+12
out.save(base/'docs/art-manifest.contact.webp',quality=88,method=4)
