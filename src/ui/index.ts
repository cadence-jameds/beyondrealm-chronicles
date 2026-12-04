import './style.css';
import {battleStory,battleSeconds} from './battle-story';
import { bindFields, breakdown, localStamp, range, readPreferences } from './planning';
import type { GameView, Service, UiAction, UiArgs, UiArchive, UiCard, UiDestination, UiFact, UiField, UiFormation, UiGraph, UiItemStack, UiLogEntry, UiPerson, UiPlanPreview, UiPort, UiRoute, UiShop, UiTrip, UiValue } from './model';
export * from './model';

const major: readonly [UiRoute, string, string][] = [
 ['town', '城鎮', 'town'], ['party', '隊伍', 'party'], ['map', '地圖', 'map'], ['expedition', '遠征', 'trip'], ['journal', '日誌', 'journal']
];
const serviceNames: Record<Service, [string, string, string]> = {
 recruit:['永久招募','招募可長期同行的夥伴','party'], shop:['商店','交易裝備及補給','shop'],
 heal:['醫療與休養','照護受傷與疲憊的隊員','heal'], learn:['技能與學習','跨領域修習與培養','learn'],
 quests:['冒險者工會','接取任務、交付物資與領取報酬','journal'], bag:['本鎮城庫','檢視物資；角色身上的裝備請到隊伍','shop'],
 tactics:['戰術編輯','設定隊員自動行動的條件','trip']
};
const iconPaths: Readonly<Record<string,string>> = {
 clock:'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
 wild:'M4 20h16M7 18l3-5-3 1 5-10 5 10-3-1 3 5m-5-3v5',
 village:'M2 11l5-4 5 4m-8-1v8h6v-8m1-1 5-5 6 5m-9-1v11h7V8',
 dungeon:'M3 20V11l4-7h10l4 7v9H3m5 0v-8l4-4 4 4v8',
 landmark:'M6 21V3m0 2c5-2 8 3 13 0v8c-5 3-8-2-13 0',
 waypoint:'M6 21V3m0 2c5-2 8 3 13 0v8c-5 3-8-2-13 0',
 boss:'M4 19h16l1-11-5 5-4-8-4 8-5-5 1 11Z',
 compass:'M12 2v3m0 14v3M2 12h3m14 0h3m-4-6-3 9-9 3 3-9 9-3ZM9 9l6 6M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
 town:'M3 11 12 3l9 8M5 10v10h14V10m-9 10v-6h4v6M17 7V4h3v5',
 party:'M20 20v-2a3 3 0 0 0-3-3h-1m-8 0H7a3 3 0 0 0-3 3v2m8-8a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-6 8a6 6 0 0 1 12 0',
 map:'m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15',
 trip:'m5 20 8-16 3 7 3-2 2 11H5Zm5-10 3 3 3-2M3 20h2',
 journal:'M5 3h14v18H7a2 2 0 0 1 0-4h12M5 19V5a2 2 0 0 1 2-2m2 5h6m-6 4h6',
 shop:'M8 6h8M8 3h8l-2 3 4 4c5 5 1 11-6 11S1 15 6 10l4-4-2-3Z',
 heal:'M9 4h6v5h5v6h-5v5H9v-5H4V9h5V4Z',
 learn:'m3 19 7-7m4-4 7-7m-1 10-5-1-1-5m-4 6 4 4m-3 5 2 2m5-9 3 3',
 more:'M5 12h1m5 0h2m5 0h1'
};
const kinds: Readonly<Record<UiLogEntry['kind'], string>> = {explore:'探索',battle:'戰鬥',return:'返程',world:'紀事',loot:'物資'};
const nodeStates: Readonly<Record<string,string>> = {known:'已知',discovered:'已發現',clue:'已確認線索',surveyed:'已勘察',completed:'已完成'};
const esc = (x: unknown):string => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));
const int = (n:number,min=0,max=100):number => Number.isFinite(n)?Math.max(min,Math.min(max,n)):min;
const cls = (s:string)=>s.replace(/[^a-z0-9-]/gi,'');
function icon(key:string):string { return `<svg class="br-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[key] ?? iconPaths.compass}"/></svg>`; }
function localImage(path:string|undefined,alt:string,css:string):string {
 if(!path || !/^(?:\.\/|\/)?[\w.\-/]+\.(?:svg|png|webp|avif|jpe?g)$/i.test(path) || path.startsWith('//') || path.includes('..')) return '';
 return `<img class="${esc(css)}" src="${esc(path.startsWith('/') || path.startsWith('./') ? path : './'+path)}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
}
function itemImage(path:string|undefined):string {
 if(!path || !/^\.\/art\/items\/[a-z0-9-]+\.webp$/.test(path))return '';
 return `<img class="br-item-image" src="${esc(path)}" alt="" width="56" height="56" decoding="async">`;
}
function itemStacks(rows:readonly UiItemStack[]|undefined):string {
 return rows?.length?`<ul class="br-item-stacks">${rows.map(i=>`<li>${itemImage(i.image)}<span>${esc(i.title)} <b>×${esc(i.quantity)}</b></span></li>`).join('')}</ul>`:'';
}
function facts(data:readonly UiFact[]|undefined):string {
 return data?.length ? `<dl class="br-facts">${data.map(f=>`<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('')}</dl>`:'';
}
function heading(title:string,lead?:string):string {return `<div class="br-page-heading"><h1 id="br-page-title" tabindex="-1">${esc(title)}</h1>${lead?`<p>${esc(lead)}</p>`:''}</div>`;}
function panel(title:string,body:string):string{return `<section class="br-panel"><h2>${esc(title)}</h2>${body}</section>`;}
function empty(message:string):string{return `<p class="br-empty">${esc(message)}</p>`;}
const nav = (route:UiRoute,label:string,glyph='compass',style='',selected=false):string => `<button class="br-nav ${style}" data-route="${route}" data-focus-key="nav:${route}:${style}" ${selected?'aria-current="page"':''}>${icon(glyph)}<span>${esc(label)}</span></button>`;

export function mountGameUI(root:HTMLElement, port:UiPort):()=>void {
 root.classList.add('br-app');
 const stage=document.createElement('div');stage.className='br-stage';root.replaceChildren(stage);
 // Fixed mobile bars can grow with text scaling, translations and safe areas.
 const mobileMeasure=new ResizeObserver(()=>{
  const nav=stage.querySelector<HTMLElement>('.br-main-nav');
  const footer=stage.querySelector<HTMLElement>('.br-plan-footer.is-final');
  const navHeight=nav&&getComputedStyle(nav).position==='fixed'?nav.offsetHeight:0;
  const reviewHeight=footer&&getComputedStyle(footer).position==='fixed'?footer.offsetHeight:0;
  root.style.setProperty('--br-phone-nav-height',navHeight+'px');
  root.style.setProperty('--br-phone-review-height',reviewHeight+'px');
 });

 let model:GameView={version:'',phase:'loading'}, route:UiRoute='town', previousPhase:GameView['phase']='loading';
 let selectedPerson:string|undefined, selectedNode:string|undefined, mapMode:'world'|'dungeon'='world', selectedSlot:number|undefined;
 let destination:string|undefined, planStep=1, planDraft:UiArgs={};
 let planAdvanced=false,planFormation=false,previewStatus:'idle'|'working'|'ready'='idle';
 let preview:UiPlanPreview|undefined,previewTimer:number|undefined,previewEpoch=0;
 let regionMapId:string|undefined,mapZoom=1,mapIndexOpen=false,searchText='',groupFilter='',personTab='overview';
 let selectedGear:string|undefined, shopMode:'buy'|'sell'='buy';
 let archiveId:string|undefined, logFilter:'all'|UiLogEntry['kind']='all', logLimit=30;
 let actionMap=new Map<string,UiAction>(), actionSequence=0, notice='', noticeState='info', pending=false, settingsOpen=false;
 let reduced = localStorageSafe('br-ui-reduced')==='1', enlarged=localStorageSafe('br-ui-large')==='1';
 let draft: { action: UiAction; id: string; title: string; form?: HTMLDialogElement; returnFocus?: HTMLElement } | undefined;
 const desktopMedia=window.matchMedia('(min-width: 721px)');
 let teamExpanded:boolean|undefined;
 let alive=true, shownMarkup='';
 const unconfirmed = new Map<string,string>();
 function intentKey(type:string,args:UiArgs):string {
  const normalize=(v:UiValue):UiValue=>Array.isArray(v)?v.map(normalize):v!==null&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,value])=>[k,normalize(value)])):v;
  return type+':'+JSON.stringify(normalize(args));
 }
 function localStorageSafe(key:string,value?:string):string | null {
  try { if(value!==undefined)localStorage.setItem(key,value); return localStorage.getItem(key); } catch { return null; }
 }
 function action(a:UiAction):string {
  const key=String(actionSequence++); actionMap.set(key,a);
  return `<div class="br-action"><button class="br-button ${a.danger?'is-danger':''}" data-action="${key}" data-focus-key="${esc(a.type+':'+JSON.stringify(a.args??{}))}" ${a.disabledReason||pending?'disabled':''}>${esc(a.label)}</button>${a.disabledReason||a.detail?`<small>${esc(a.disabledReason??a.detail)}</small>`:''}</div>`;
 }
 const actions=(list:readonly UiAction[]|undefined):string=>list?.length?`<div class="br-actions">${list.map(action).join('')}</div>`:'';
 function quality(c:UiCard|undefined):string {
  return c&&(c.quality||c.identified===false)?`<span class="br-quality" data-quality="${esc(c.quality??'')}">${icon('compass')}${esc(c.quality??'')}${c.identified===false?(c.quality?' · 未鑑定':'未鑑定'):''}</span>`:'';
 }
 function card(c:UiCard):string {
  return `<article class="br-card ${c.tone?'is-'+cls(c.tone):''}">${c.icon==='item'?itemImage(c.image):localImage(c.image,'','br-card-image')}<div><h3>${esc(c.title)}</h3>${quality(c)}${c.subtitle?`<p class="br-meta">${esc(c.subtitle)}</p>`:''}${c.description?`<p>${esc(c.description)}</p>`:''}${facts(c.facts)}${actions(c.actions)}</div></article>`;
 }
 function groupedCards(data:readonly UiCard[],fallback:string):string {
  const matches=data.filter(c=>(!groupFilter||c.section===groupFilter)&&[c.title,c.subtitle,c.description,c.quality,c.identified===false?'未鑑定':'',...(c.facts?.map(f=>f.value)??[])].join(' ').toLowerCase().includes(searchText.trim().toLowerCase()));
  const groups=[...new Set(matches.map(c=>c.section??''))];
  return !groups.length?empty(fallback):groups.map(k=>`<section class="br-service-chapter">${k?`<h2>${esc(k)}</h2>`:''}${cards(matches.filter(c=>(c.section??'')===k),fallback)}</section>`).join('');
 }
 const cards=(data:readonly UiCard[]|undefined,fallback:string):string=>data?.length?`<div class="br-cards">${data.map(card).join('')}</div>`:empty(fallback);
 function meter(label:string,current:number,max:number):string {
  return `<div class="br-meter is-${label.toLowerCase()}"><span>${label} <b>${esc(current)}／${esc(max)}</b></span><progress value="${int(current,0,Math.max(1,max))}" max="${Math.max(1,max)}" aria-label="${label}"></progress></div>`;
 }
 function person(p:UiPerson):string {
  return `<div class="br-person">${localImage(p.image,'','br-portrait')}<div><h2>${esc(p.title)}</h2><p class="br-meta">Lv.${esc(p.level)} · ${esc(p.condition)}${p.principal?' · 主角':''}</p>${meter('HP',p.hp,p.maxHp)}${meter('MP',p.mp,p.maxMp)}</div></div>`;
 }
 function formation(f:UiFormation):string {
  const cell = (id:string|null,i:number):string=>{
   const p=model.people?.find(m=>m.id===id); const labels=['前排','中排','後排'];
   return f.swap ? `<button class="br-cell ${selectedSlot===i?'is-selected':''}" data-slot="${i}" draggable="${Boolean(id)}" data-focus-key="slot:${i}" aria-pressed="${selectedSlot===i}" aria-label="${labels[Math.floor(i/3)]}第 ${i%3+1} 格，${esc(p?.title??'空位')}">${localImage(p?.image,'','br-cell-img')}<span>${esc(p?.title??'空位')}</span></button>`
   : `<div class="br-cell">${localImage(p?.image,'','br-cell-img')}<span>${esc(p?.title??'空位')}</span></div>`;
  };
  return `<p class="br-meta">${f.swap?'點選兩格交換，比較容易操作。':'出征隊形已鎖定。'}</p><div class="br-formation">${[0,1,2].map(row=>`<div class="br-formation-row"><span>${['前排','中排','後排'][row]}</span>${[0,1,2].map(col=>cell(f.slots[row*3+col]??null,row*3+col)).join('')}</div>`).join('')}</div>`;
 }
 function scene(path:string|undefined,alt:string,title?:string,description?:string):string {
  const art=localImage(path,alt,'br-scene-image');
  return art || title ? `<div class="br-scene ${art?'has-art':'no-art'}">${art}${title?`<div class="br-scene-text"><p class="br-kicker">遠征手札</p><h2>${esc(title)}</h2>${description?`<p>${esc(description)}</p>`:''}</div>`:''}</div>`:'';
 }
 function graph(g:UiGraph):string {
  const w=int(g.width??600,10,2200),h=int(g.height??400,10,2200);
  const known=new Map(g.nodes.filter(n=>n.status!=='unknown').map(n=>[n.id,n]));
  const current=g.nodes.find(n=>n.current&&n.status!=='unknown');
  const cur=g.nodes.find(n=>n.id===selectedNode&&n.status!=='unknown');
  const x=(n:number)=>int(n,w*.035,w*.965),y=(n:number)=>int(n,h*.035,h*.965);
  const lines=g.edges.map(e=>{
   const a=known.get(e.from),b=known.get(e.to);
   if(!a||!b)return '';
   return `<line class="${e.shortcut?'is-shortcut ':''}${e.route?'route-'+cls(e.route):''}" x1="${x(a.x)}" y1="${y(a.y)}" x2="${x(b.x)}" y2="${y(b.y)}"/>`;
  }).join('');
  const isMine=mapMode==='dungeon';
  const image=g.image??(!isMine?'./art/locations/world-map.webp':undefined);
  const isWaypoint=(n:UiGraph['nodes'][number])=>!isMine&&(n.kind==='waypoint'||n.kind==='landmark');
  const marker=(n:UiGraph['nodes'][number],i:number)=>{
   const spot=`left:${x(n.x)*100/w}%;top:${y(n.y)*100/h}%`;
   if(n.status==='unknown')return `<span class="br-map-point is-unknown ${isWaypoint(n)?'is-transit-dot':''}" style="${spot}" aria-label="未知地點">${isWaypoint(n)?'':'?'}</span>`;
   const kind=n.kind??(n.id==='town'?'town':n.id==='mine'?'dungeon':'waypoint');
   return `<button class="br-map-point kind-${cls(kind)} is-${cls(n.status)} ${n.current?'is-current':''} ${isWaypoint(n)?'is-transit-dot':'is-major-marker'}" data-node="${i}" data-focus-key="node:${esc(n.id)}" style="${spot}" aria-pressed="${n.id===selectedNode}" aria-label="${esc(n.title+'，'+nodeStates[n.status]+(n.current?'，目前位置':''))}"><i aria-hidden="true">${isWaypoint(n)?'':icon(kind)}</i>${isWaypoint(n)?'':`<span>${esc(n.title)}</span>`}</button>`;
  };
  const indexed=(n:UiGraph['nodes'][number])=>n.status!=='unknown'&&!isWaypoint(n);
  const pocketIndex=`<details class="br-map-index" ${mapIndexOpen?'open':''}><summary>${isMine?'已知地點清單':'已知主要地點'}（${g.nodes.filter(indexed).length}）</summary><div>${g.nodes.map((n,i)=>!indexed(n)?'':`<button class="br-subtle" data-node="${i}" aria-pressed="${n.id===selectedNode}">${icon(n.kind??'map')} ${esc(n.title)}</button>`).join('')}</div></details>`;
  const label=cur?.title??'地點筆記';
  const detail=cur?card({...cur,title:nodeStates[cur.status]??'已知地點'}):current?`<p>隊伍目前在 <strong>${esc(current.title)}</strong>。點選地點，可查閱已知危險、任務及旅行方式。</p>`:empty('從地圖點選已知地點，查看位置、旅程與冒險情報。');
  return `<div class="br-map-layout"><section class="br-map-sheet" aria-label="${esc(g.label??'地圖')}"><div class="br-map-toolbar"><span>${icon('compass')}${esc(g.label??(isMine?'地下城路網':'旅人地圖'))}</span><div><button class="br-map-control" data-zoom="out" aria-label="縮小地圖" ${mapZoom<=1?'disabled':''}>−</button><button class="br-map-control" data-zoom="in" aria-label="放大地圖" ${mapZoom>=2?'disabled':''}>＋</button><button class="br-map-control" data-zoom="home" aria-label="重設地圖比例">重設</button>${current?'<button class="br-map-control" data-zoom="locate">定位隊伍</button>':''}</div></div>
   <div class="br-map-viewport" data-map-viewport tabindex="0" aria-label="可捲動地圖"><div class="br-map ${isMine?'is-dungeon':'is-world'} ${mapZoom>1?'is-zoomed':''}" style="--map-ratio:${w}/${h};--map-scale:${mapZoom};--map-width:${mapZoom*100}%">
   ${localImage(image,'','br-map-image')}<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><g>${lines}</g></svg>${g.nodes.map(marker).join('')}</div></div>
   <p class="br-map-key"><span>◆ 主要地點</span>${isMine?'':'<span>· 途經點</span>'}<span>● 目前位置</span><span>✓ 已完成</span><span>？未知</span><span class="map-route-plan">━ 預定</span><span class="map-route-back">━ 返程</span><span>┄ 捷徑</span></p>${pocketIndex}</section>
   <aside class="br-folio-sheet br-map-details" aria-label="地點情報" tabindex="-1"><p class="br-kicker">旅行指南</p><h2>${esc(label)}</h2>${detail}${cur?'<button class="br-subtle br-mobile-only" data-zoom="map-top">回到地圖</button>':''}</aside></div>`;
 }
 function log(entries:readonly UiLogEntry[],cut=entries.length):string {
  const closed=new Set(entries.filter(e=>e.battleRecap&&e.battleRecap.outcome!=='ACTIVE').map(e=>e.time));
  const named=new Set(entries.filter(e=>e.kind==='battle'&&e.id.endsWith(':encounter')).map(e=>e.time));
  const visible=entries.filter(e=>!(e.kind==='battle'&&(
    e.text==='隊伍結束交戰。'&&closed.has(e.time)||
    e.text==='隊伍遭遇魔物，勘查暫停。'&&named.has(e.time)
  ))).slice(0,cut);
  if(!visible.length)return empty('沒有符合條件的日誌。');
  return `<ol class="br-log">${visible.map(l=>{
   const b=l.battleRecap;
   const stamp=`<div class="br-log-meta"><time>${esc(l.time)}</time><span>${b?'戰鬥':kinds[l.kind]}</span></div>`;
   if(!b)return `<li class="log-${cls(l.kind)}">${stamp}<p>${esc(l.text)}</p>${l.detail?.length||l.tactics?.length?`<details data-log-id="${esc(l.id)}"><summary>查看詳細紀錄</summary>${l.detail?.length?`<ol>${l.detail.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:''}${l.tactics?.length?`<h4>戰術分析</h4><ul>${l.tactics.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}</details>`:''}</li>`;
   const story=battleStory(b),t=story.stats;
   const enemies=b.enemies.map(x=>x.name+' ×'+x.count).join('、');
   const row=(x:typeof story.activity[number],full:boolean)=>`<li class="br-beat is-${cls(x.tone)}"><div class="br-beat-meta"><time>+${esc(x.at)}</time><span>${esc(x.label)}</span></div><p>${esc(x.text)}</p>${x.facts.length?`<small>${esc(x.facts.join(' ・ '))}</small>`:''}${full&&x.tactics?.length?`<details data-log-id="trace:${esc(x.id)}"><summary>為什麼選這一招</summary><ul>${x.tactics.map(line=>`<li>${esc(line)}</li>`).join('')}</ul></details>`:''}</li>`;
   const title=story.active?'戰鬥正在發生':'這一戰的關鍵時刻';
   const stats=[
    ...(t.dealt?[{label:'打掉敵人生命',value:t.dealt}]:[]),
    ...(t.taken?[{label:'隊伍承傷',value:t.taken}]:[]),
    ...(t.heal?[{label:'戰技治療',value:'+'+t.heal+' HP'}]:[]),
    ...(t.shield?[{label:'結界吸收',value:t.shield}]:[]),
    ...(t.blocks?[{label:'隊伍格擋',value:t.blocks+' 次'}]:[]),
    ...(t.exp?[{label:'本戰隊伍經驗',value:'+'+t.exp}]:[]),
   ];
   return `<li class="log-battle has-recap br-story-card ${story.active?'is-active':b.outcome==='WON'?'is-victory':'is-retreat'}">${stamp}
    <header class="br-recap-title"><strong>遭遇 ${esc(enemies||'未記錄對手')}</strong><span class="br-recap-outcome ${b.outcome==='WON'?'is-win':''}">${esc(story.outcome)}</span></header>
    <p class="br-caption">${esc(l.text)} ・ ${story.active?'交戰已過':'交戰耗時'} ${esc(battleSeconds(b.elapsedMs))}</p>
    ${story.moments.length?`<section class="br-beat-box"><h3>${title}</h3><ol class="br-beat-flow">${story.moments.map(x=>row(x,false)).join('')}</ol></section>`:`<p class="br-caption">${story.active?'雙方剛照面，已發生的行動會記在這裡。':'這場的舊紀錄沒有足夠資料整理關鍵時刻。'}</p>`}
    <ul class="br-recap-party" aria-label="${story.active?'隊員目前狀況':'隊員打完這一戰時的狀況'}">${story.party.map(m=>`<li>${esc(m.name)} <strong>${m.hp}／${m.maxHp} HP</strong>${m.missing?`<span class="br-injury">失蹤</span>`:m.injury&&m.injury!=='無傷勢'?`<span class="br-injury">${esc(m.injury)}</span>`:''}${m.downed?'<span>曾倒下</span>':''}</li>`).join('')}</ul>
    ${stats.length?`<div class="br-battle-tally">${facts(stats)}</div>`:''}
    <details data-log-id="${esc(l.id)}"><summary>逐步戰報（${b.actions.length} 筆）</summary><p class="br-caption">照實發生的順序。每招的傷害、治療、格擋和耗魔都在這裡。</p><ol class="br-recap-steps">${story.activity.map(x=>row(x,true)).join('')}</ol></details>
    </li>`;
  }).join('')}</ol>`;
 }
 function title():string {
  return `<main class="br-title" id="br-content">${localImage(model.titleArt,'','br-title-art')}<div class="br-title-sheet">${icon('compass')}<p class="br-kicker">一頁一趟，寫下異界旅程</p><h1 id="br-page-title" tabindex="-1">異界遠征錄</h1><p class="br-brand-en">Beyondrealm Chronicles</p><p class="br-meta">${esc(model.version)} · 單機離線原型</p>${model.phaseMessage?`<p>${esc(model.phaseMessage)}</p>`:''}${settingsOpen?settings():`${actions(model.titleActions)}<button class="br-subtle" data-ui="title-settings">設定與存檔</button>`}</div></main>`;
 }
 function settings():string{
  return `<section class="br-settings"><h2>設定與存檔</h2>${facts([{label:'版本',value:model.version},{label:'存檔',value:model.saveStatus??'尚無確認資料'},{label:'離線',value:model.offlineStatus??'依本機啟動環境'}])}<label><input type="checkbox" data-setting="text" data-focus-key="settings:text" ${enlarged?'checked':''}> 放大介面文字</label><label><input type="checkbox" data-setting="motion" data-focus-key="settings:motion" ${reduced?'checked':''}> 減少動態</label><div class="br-actions">${port.exportSave?`<button class="br-button" data-ui="export" ${pending?'disabled':''}>匯出備份</button>`:''}${port.stageImport?`<label class="br-file br-button">檢查匯入備份<input type="file" accept=".json,.brc,application/json,application/octet-stream" data-import aria-label="選擇備份檔"></label>`:''}</div><p class="br-meta">匯入會先檢查，不會立即覆蓋既有進度。</p>${model.phase==='title'?'<button class="br-subtle" data-ui="title-settings">返回標題</button>':''}</section>`;
 }
 function availableDestinations():readonly UiDestination[] {
  const p=model.prep;
  if(p?.destinations?.length)return p.destinations;
  if(!p?.actions.some(a=>a.type==='depart'))return [];
  const mine=model.worldMap?.nodes.find(n=>n.id==='mine'&&n.status!=='unknown');
  return [{id:'mine',title:mine?.title??'邊境廢棄礦坑',description:mine?.description, image:mine?.image??'./art/locations/mine-entry.webp',kind:'dungeon'}];
 }
 function plannerAction():UiAction|undefined {
  const p=model.prep;
  const dest=availableDestinations().find(d=>d.id===destination);
  const base=p?.actions.find(a=>a.type==='depart');
  if(!dest||!base&&!dest.depart)return undefined;
  const a=dest.depart??base!;
  return {...a,args:{...a.args,region:dest.id},disabledReason:dest.blockedReason??a.disabledReason};
 }
 function plannerConfig():ReturnType<typeof bindFields>|undefined {
  const a=plannerAction();return a?bindFields(a,planDraft):undefined;
 }
 function planButton(label='規劃遠征',dest?:string,extra=''):string {
  return `<button class="br-button br-plan-button ${extra}" data-plan-open="${esc(dest??'')}" data-focus-key="plan-open:${esc(dest??'')}">${icon('compass')} ${esc(label)}</button>`;
 }
 function openPlan(dest?:string):void {
  if(model.trip){move('expedition');return;}
  if(model.recovery?.busy||model.recovery?.actions?.length){notice='請先完成離線追趕或時間確認，再規劃遠征。';noticeState='warn';render();return;}
  const selected=availableDestinations().find(d=>d.id===dest&&!d.blockedReason);
  if(selected){
   if(destination!==selected.id)planDraft=readPreferences(localStorageSafe('br-plan-draft-v2:'+selected.id));
   destination=selected.id;planStep=2;
  } else planStep=1;
  preview=undefined;previewStatus='idle'; move('plan');
  if(selected)schedulePlanPreview();
 }
 function planEstimate():string {
  if(planStep===1)return empty('先選擇目的地，就會列出前往、探索及返城時間。');
  if(previewStatus==='working')return '<p class="br-caption" role="status">正在以目前路線與補給重新估算……</p>';
  if(!preview)return empty(port.preview?'目前沒有可用的估算。':'目前未連接估算功能，無法確認返城時間。');
  const p=preview;
  return `<div class="br-eta">${icon('clock')}<div><strong>預計返城</strong><span>${esc(range(p.eta,true))}</span><small>本地時間 · 預估，不是保證</small></div></div>`+
   `<div class="br-total"><span>預估總耗時</span><strong>${esc(range(p.total))}</strong></div><dl class="br-itinerary">${breakdown.map(([k,label])=>`<div><dt>${esc(label)}</dt><dd>${esc(range(p[k]))}</dd></div>`).join('')}</dl>`+
   (p.routeLabels?.length?`<h3>已知路線</h3><ol class="br-route-string">${p.routeLabels.map(label=>`<li>${esc(label)}</li>`).join('')}</ol>`:'')+facts(p.supplies)+
   (p.warnings?.length?`<ul class="br-plan-cautions">${p.warnings.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`:'')+
   (p.uncertainty?`<p class="br-caption">${esc(p.uncertainty)}</p>`:'')+
   (p.blockedReason?`<p class="br-warning" role="status">${esc(p.blockedReason)}</p>`:'');
 }
 function depthPicker(field:UiField|undefined):string {
  if(field?.kind!=='select')return '';
  const selected=field.options.find(o=>o.value===field.value)?.label??'選擇';
  return `<details class="br-plan-depth" data-depth-picker><summary data-focus-key="depth:summary"><span>${esc(field.label)}</span><strong>${esc(selected)}</strong></summary><div class="br-depth-choices" role="group" aria-label="${esc(field.label)}">${field.options.map(o=>`<button type="button" data-plan-depth="${esc(o.value)}" aria-pressed="${o.value===field.value}">${esc(o.label)}</button>`).join('')}</div></details>`;
 }
 function setupPage(a:UiAction,bound:ReturnType<typeof bindFields>):string {
  const selected=availableDestinations().find(d=>d.id===destination);
  const members=model.formation?.slots.flatMap(id=>model.people?.filter(p=>p.id===id)??[])??[];
  const featured=members.map(p=>`<div class="br-plan-member">${localImage(p.image,'','br-roster-img')}<span><strong>${esc(p.title)}</strong><small>Lv.${p.level} · ${esc(p.condition)}</small></span></div>`).join('');
  const equipment=members.flatMap(p=>p.equipment??[]).map(e=>e.title);
  const purposes=[['EXPLORE','勘查','先認識路線'],['RESOURCE','採集','以回收物資為主'],['CHALLENGE','挑戰首領','深入到最深處']] as const;
  const purpose=bound.args.purpose;
  return `<p class="br-plan-location">${icon(selected?.kind??'map')} <b>${esc(selected?.title??'目的地')}</b></p>`+
   `<form class="br-plan-form" data-plan-form novalidate><div class="br-plan-presets" role="group" aria-label="遠征目標">${purposes.map(([id,name,detail])=>`<button type="button" data-plan-preset="${id}" data-focus-key="preset:${id}" aria-pressed="${purpose===id}"><strong>${name}</strong><small>${detail}</small></button>`).join('')}</div>`+
   `<p class="br-caption">隊員會用身上裝備自動作戰；有人倒下就撤回。</p>${depthPicker(bound.data.find(f=>f.key==='depth'))}`+
   `<details class="br-plan-advanced" ${planAdvanced?'open':''}><summary>路線、補給與撤退設定</summary><div class="br-plan-fields">${fields(bound.data.filter(f=>f.key!=='depth'),true)}</div></details></form>`+
   `<details class="br-plan-roster br-plan-formation" ${planFormation?'open':''}><summary>隨行 ${members.length} 人 · 查看隊伍與裝備</summary><div class="br-plan-member-list">${featured||empty('尚未選定可出征的隊員。')}</div>${equipment.length?`<p class="br-caption">已裝備：${esc(equipment.join('、'))}</p>`:''}${model.formation?formation(model.formation):''}<div class="br-plan-links">${nav('party','編輯隊伍','party')}${model.services?.bag?nav('bag','查看裝備','shop'):''}${model.services?.tactics?nav('tactics','查看戰術','trip'):''}</div></details>`+
   (a.disabledReason?`<p class="br-warning">${esc(a.disabledReason)}。</p>`:'')+
   `<div class="br-plan-footer"><button class="br-subtle" data-plan-step="1">選其他目的地</button><button class="br-button" data-plan-step="3" ${a.disabledReason?'disabled':''}>檢視行程與返城</button></div>`;
 }
 function finishPage(a:UiAction,bound:ReturnType<typeof bindFields>):string {
  const selected=availableDestinations().find(d=>d.id===destination);
  const summary=bound.data.filter(f=>['purpose','depth','route','rations','bandages'].includes(f.key)).map(f=>({label:f.label,value:f.kind==='boolean'?f.value?'啟用':'不啟用':f.kind==='select'?(f.options.find(o=>o.value===f.value)?.label??f.value??'未選'):(f.value??'未填')}));
  return `<p class="br-plan-location">${icon(selected?.kind??'map')} <b>${esc(selected?.title??'目的地')}</b></p><p>確認後隊伍與補給會進入在途狀態。若放棄深入，隊伍仍要沿可行路線走回城鎮。</p>`+
   `<section class="br-plan-route-review">${facts(summary)}${facts(model.prep?.facts)}</section>`+
   `<div class="br-plan-footer is-final"><button class="br-subtle" data-plan-step="2">回到整備設定</button><div data-launch-action>${launchButton(a)}</div></div>`;
 }
 function launchButton(a:UiAction):string {
  const blocked=model.recovery?.busy||model.recovery?.actions?.length;
  const why=pending?'正在送出出征命令':blocked?'等待存檔恢復或時鐘確認':a.disabledReason??preview?.blockedReason??(previewStatus==='working'?'正在重新估算':!preview?'目前沒有可以核對的估算':undefined);
  return `<button class="br-button br-launch" data-ui="launch" ${why?'disabled':''}>${icon('trip')} 正式出征</button>${why?`<p class="br-caption">${esc(why)}</p>`:''}`;
 }
 function planPage():string {
  const all=availableDestinations(), list=all.filter(d=>!d.blockedReason||!!d.image), a=plannerAction(), bound=plannerConfig();
  const stageLabel=['','選擇目的地','整備隊伍','確認時間'];
  const steps=`<ol class="br-steps">${stageLabel.slice(1).map((label,i)=>`<li ${i+1===planStep?'aria-current="step"':''} class="${i+1<=planStep?'is-reached':''}"><span>${i+1}</span>${label}</li>`).join('')}</ol>`;
  let main='';
  if(planStep===1||!a||!bound)main= `<h2>要去哪裡？</h2><p class="br-caption">第一次出征可選外圍區域，先熟悉隊伍與返程。</p><div class="br-destination-grid">${list.map(d=>`<article class="br-destination">${localImage(d.image,'','br-destination-art')}<div><span class="br-kicker">${esc(d.badge??d.subtitle??'可探索地點')}</span><h3>${esc(d.title)}</h3><p>${esc(d.description)}</p>${facts(d.facts)}${d.blockedReason?`<p class="br-caption">${esc(d.blockedReason)}</p>`:planButton('整備這趟遠征',d.id)}</div></article>`).join('')||empty('沒有可規劃的目的地。請先回城或取得通行條件。')}</div>${all.length>list.length?'<p class="br-caption br-discovery-hint">'+icon('map')+' 有些路仍藏在手札外。完成鄰近地區的勘查後，再翻閱地圖。</p>':''}`;
  else if(planStep===2)main=`<h2>準備怎麼走？</h2>${setupPage(a,bound)}`;
  else main=`<h2>確認出發計畫</h2>${finishPage(a,bound)}`;
  return heading('規劃遠征','在出發前知道要走多久、預計何時回來。')+steps+`<div class="br-plan-layout ${planStep===3?'is-review':''}"><section class="br-folio-sheet br-plan-main">${main}</section><aside class="br-folio-sheet br-plan-estimate" aria-label="行程估算"><p class="br-kicker">回程札記</p><h2>行程與返城</h2><div data-plan-estimate></div>${planStep>1&&port.preview?'<button class="br-subtle br-refresh-plan" data-ui="refresh-plan">重新估算</button>':''}</aside></div>`;
 }
 function renderEstimate():void {
  if(route!=='plan')return;
  const host=root.querySelector<HTMLElement>('[data-plan-estimate]');if(host)host.innerHTML=planEstimate();
  const actionHost=root.querySelector<HTMLElement>('[data-launch-action]');const a=plannerAction();if(actionHost&&a)actionHost.innerHTML=launchButton(a);
 }
 function schedulePlanPreview():void {
  if(previewTimer!==undefined)window.clearTimeout(previewTimer);
  const a=plannerAction(), bound=plannerConfig(), gen=++previewEpoch;
  if(!a||!bound||!port.preview){preview=undefined;previewStatus='idle';renderEstimate();return;}
  preview=undefined;previewStatus='working';renderEstimate();
  previewTimer=window.setTimeout(async()=>{
   try {
    const ret=await port.preview!(bound.args);
    if(gen!==previewEpoch||!alive)return;
    preview=ret;previewStatus='ready';
   } catch(error){
    if(gen!==previewEpoch||!alive)return;
    preview={blockedReason:error instanceof Error?error.message:'無法讀取估算，請稍後重試。'};previewStatus='ready';
   }
   renderEstimate();
  },150);
 }
 function changePlannerField(el:HTMLInputElement|HTMLSelectElement):boolean {
  if(!el.closest('[data-plan-form]'))return false;
  if(el instanceof HTMLInputElement&&el.type==='number'&&(!el.value||!el.checkValidity()))return true;
  planDraft={...planDraft,[el.name]:el instanceof HTMLInputElement&&el.type==='checkbox'?el.checked:el instanceof HTMLInputElement&&el.type==='number'?el.valueAsNumber:el.value};
  schedulePlanPreview();return true;
 }
 function mapPage():string {
  const graphData=currentGraph();
  const maps=Object.entries(model.regionMaps??{});const useLegacy=!!model.dungeonMap&&!maps.length;
  return heading('旅途地圖','從你已知的地點開始。選定地點不會直接出發。')+`<div class="br-tabs">${model.worldMap?`<button data-map="world" data-focus-key="map:world" aria-pressed="${mapMode==='world'}">世界地圖</button>`:''}${useLegacy?`<button data-map="dungeon" data-focus-key="map:dungeon" aria-pressed="${mapMode==='dungeon'}">邊境廢棄礦坑</button>`:''}${maps.map(([id,region])=>`<button data-region-map="${esc(id)}" data-focus-key="map:${esc(id)}" aria-pressed="${mapMode==='dungeon'&&regionMapId===id}">${esc(region.label??availableDestinations().find(d=>d.id===id)?.title??'區域地圖')}</button>`).join('')}</div>`+(graphData?graph(graphData):empty('尚未取得這一區域的地圖。'));
 }
 function town():string {
  const t=model.town;
  const identity=t?.identity;
  const next=model.trip?'遠征正在進行':model.settlement?'歸來後再出發':'下一趟，從這裡開始';
  const serviceTiles=(Object.entries(serviceNames) as [Service,[string,string,string]][]).filter(([k])=>model.services?.[k]).map(([k,[label,desc,glyph]])=>{
   const s=model.services?.[k];return `<button class="br-town-tile" data-route="${k}" data-focus-key="tile:${k}">${localImage(s?.image,'','br-town-tile-image')}<div>${icon(glyph)}<strong>${esc((k==='recruit'||k==='shop'||k==='heal'||k==='learn'||k==='quests')?k==='quests'?label:s?.title??label:label)}</strong><small class="br-town-role">${esc(k==='quests'?'接取與交付委託':label)}<span> · ${esc(desc)}</span></small></div></button>`;
  }).join('');
  return `<section class="br-town-cover town-${cls(identity?.id??'')}">${localImage(t?.art,'城鎮水彩全景','br-town-art')}<div class="br-town-intro"><p class="br-kicker">${esc(identity?.tag??'旅程的起點 · 城鎮')}</p><h1 id="br-page-title" tabindex="-1">${esc(t?.name??'城鎮')}</h1><p>${esc(t?.lead??'先選目的地，隊伍會自行探索並返城。')}</p><div class="br-town-cta">${model.trip?nav('expedition','打開遠征手札','trip'):model.prep?planButton():''}${nav('map','攤開地圖','map')}</div></div></section>
   <div class="br-town-content"><section class="br-town-services"><p class="br-kicker">鎮上的熟面孔</p><h2>城鎮服務</h2>${identity?.specialties.length?`<div class="br-local-goods"><strong>本地特色商品</strong><ul>${identity.specialties.map(item=>`<li>${itemImage(item.image)} ${esc(item.name)}</li>`).join('')}</ul></div>`:''}<div class="br-town-tiles">${serviceTiles||empty('目前沒有可用的城鎮服務。')}</div></section>
   <aside class="br-folio-sheet br-town-note"><p class="br-kicker">給旅人的便箋</p><h2>${next}</h2>${facts(t?.summary)}
   ${!model.trip&&!model.archive?.length?`<ol class="br-first-steps"><li>到招募處找個夥伴，或獨自探索。</li><li>準備乾糧與繃帶，查看隊形。</li><li>規劃遠征，確認預計返城時間後出發。</li></ol>`:''}
   ${t?.jobs?.length?cards(t.jobs,''):empty('目前沒有進行中的療程或學習。')}</aside></div>`;
 }
 function gear(p:UiPerson):string {
  if(!p.equipmentSlots?.length)return (p.equipment?.length?cards(p.equipment,''):empty('目前沒有已裝備的物品。'))+nav('bag','打開城庫','shop');
  const current=p.equipmentSlots.find(v=>v.id===selectedGear)??p.equipmentSlots[0]!;
  const showItem=(c:UiCard)=>card({...c,actions:undefined});
  return `<div class="br-gear-layout"><section><h3>裝備欄</h3><p class="br-caption">選一個部位，就能查看已穿戴與可替換的裝備。</p><div class="br-gear-slots">${p.equipmentSlots.map(v=>`<button type="button" data-gear-slot="${esc(v.id)}" data-focus-key="gear:${esc(v.id)}" aria-pressed="${current.id===v.id}">${v.item?itemImage(v.item.image):`<span class="br-empty-gear-icon">${icon('compass')}</span>`}<span><strong>${esc(v.title)}</strong><small>${esc(v.item?.title??'未裝備')}</small>${quality(v.item)}</span></button>`).join('')}</div></section><section class="br-gear-detail"><h3>${esc(current.title)} · 已穿戴</h3>${current.item?card(current.item):empty('此部位尚未裝備。')}<h3>從本鎮城庫替換</h3>${current.choices?.length?current.choices.map(c=>`<article class="br-gear-option">${showItem(c)}${c.comparison?.length?`<details class="br-comparison" data-log-id="gear-compare:${esc(current.id+':'+c.id)}"><summary>換裝後的差異</summary>${facts(c.comparison)}</details>`:''}${actions(c.actions)}</article>`).join(''):empty('本鎮城庫目前沒有此部位的替換裝備。')}${nav('bag','打開城庫','shop')}</section></div>`;
 }
 function proficiencies(p:UiPerson):string {
  const rows=p.proficiencies??[];
  const by=[...new Set(rows.map(c=>c.section??'其他'))];
  return `<section><h3>技能與武器熟練度</h3><p class="br-caption">所有項目皆列出；還沒練過的項目顯示 Lv.0。熟練度與是否已習得是兩回事。</p>${p.learnedSkills?`<details class="br-known-skills" data-log-id="person:skills:${esc(p.id)}"><summary>已習得的技能（${p.learnedSkills.length}）</summary>${cards(p.learnedSkills,'目前尚未習得技能。')}${nav('learn','前往導師','learn')}</details>`:''}${by.map(key=>`<section class="br-proficiency"><h4>${esc(key)}</h4><ul>${rows.filter(c=>(c.section??'其他')===key).map(c=>`<li>${localImage(c.image,'','br-object-icon')}<div><strong>${esc(c.title)}</strong>${c.description?`<small>${esc(c.description)}</small>`:''}</div><div>${c.subtitle?`<b>${esc(c.subtitle)}</b>`:''}${facts(c.facts)}</div></li>`).join('')}</ul></section>`).join('')||empty('尚無可顯示的熟練度。')}${nav('learn','查閱可學技藝','learn')}</section>`;
 }
 function shopPage(shop:UiShop):string {
  const buying=shopMode==='buy', stock=buying?shop.buy:shop.sell;
  const filters=[...new Set(stock.flatMap(x=>x.section?[x.section]:[]))];
  const rows=stock.filter(x=>(!groupFilter||x.section===groupFilter)&&x.title.includes(searchText.trim()));
  return `<section class="br-market"><div class="br-market-head"><nav class="br-tabs" aria-label="交易類型"><button type="button" data-shop-mode="buy" data-focus-key="shop:buy" aria-pressed="${buying}">向商人購買</button><button type="button" data-shop-mode="sell" data-focus-key="shop:sell" aria-pressed="${!buying}">出售城庫物品</button></nav><p>持有銀幣 <strong>${esc(shop.silver.toLocaleString('zh-TW'))}</strong></p></div><p class="br-caption">${buying?'購入商品會放進本鎮城庫。':'只能賣本鎮城庫的物品；已穿戴或仍在遠征中的裝備不會列在這裡。'}</p>${stock.length>5?`<div class="br-market-filter"><label>找商品<input type="search" data-service-search data-focus-key="market-search" placeholder="輸入裝備或物資名稱" value="${esc(searchText)}"></label><label>分類<select data-service-filter data-focus-key="market-group"><option value="">全部</option>${filters.map(k=>`<option ${k===groupFilter?'selected':''} value="${esc(k)}">${esc(k)}</option>`).join('')}</select></label></div>`:''}<div class="br-market-stock">${rows.map(o=>{
   const itemFacts=o.facts?.filter(f=>!['庫存','單價','售價','收購價'].includes(f.label));
   const quantityField=o.action.fields?.find(f=>f.kind==='number'&&f.key==='quantity');
   const ticket={...o.action,label:(buying?'購買 ':'出售 ')+o.title,detail:undefined,
    disabledReason:o.action.disabledReason??(o.maxQuantity<1?'目前無法交易':undefined),
    fields:[...(o.action.fields??[]).filter(f=>f.key!=='quantity'),{...quantityField,key:'quantity',label:'件數',kind:'number' as const,min:1,max:o.maxQuantity,value:1}]};
   const key=String(actionSequence++);actionMap.set(key,ticket);
   return `<article class="br-market-item">${itemImage(o.image)}<div><h3>${esc(o.title)}</h3>${quality(o)}<p class="br-caption">${esc(o.subtitle??'')}${o.owned!==undefined?` · 本鎮持有 ${esc(o.owned)} 件`:''}</p>${o.facts?.some(f=>f.label==='庫存')?`<p class="br-caption">庫存：${esc(o.facts.find(f=>f.label==='庫存')?.value)}</p>`:''}${itemFacts?.length?`<details class="br-market-specs" data-log-id="market:${esc(o.id)}"><summary>裝備數值</summary>${facts(itemFacts)}</details>`:''}</div><div class="br-market-price"><strong>${esc(o.unitPrice)} 銀幣<small>／件</small></strong><button type="button" class="br-button" data-action="${key}" data-focus-key="trade:${esc(shopMode+':'+o.id)}" aria-label="${esc(ticket.label)}" ${ticket.disabledReason||pending?'disabled':''}>${buying?'購買':'出售'}</button>${ticket.disabledReason?`<small>${esc(ticket.disabledReason)}</small>`:''}</div></article>`;
  }).join('')||empty(stock.length?'沒有符合搜尋的商品。':buying?'商人暫時沒有出售商品。':'目前沒有可出售的本鎮城庫物品。')}</div></section>`;
 }
 function party():string {
  const roster=model.people??[], p=roster.find(x=>x.id===selectedPerson)??roster[0];
  if(!p)return heading('夥伴名冊')+empty('名冊尚無可用人物。');
  const tabs=[['overview','人物'],['gear','裝備'],['training','熟練度']];
  const selectors=`<nav class="br-tabs" aria-label="人物資料頁籤">${tabs.map(([id,label])=>`<button data-person-tab="${id}" aria-pressed="${personTab===id}">${label}</button>`).join('')}</nav>`;
  const statActions=p.actions?.filter(a=>a.type==='stat'), rosterActions=p.actions?.filter(a=>a.type!=='stat');
  const details=personTab==='training'?proficiencies(p):
   personTab==='gear'?gear(p):
   facts([{label:'目前經驗',value:p.exp??'未提供'},{label:'升級所需',value:p.nextExp??'未提供'},...(p.stats??[])])+actions(rosterActions)+
   (statActions?.length?`<section><h3>屬性配點</h3><p class="br-caption">確認後會扣除自由點；此原型不提供重配。</p>${actions(statActions)}</section>`:'')+
   (p.talents?.length?`<h3>初始天賦</h3>${cards(p.talents,'')}`:'')+
   (p.memories?.length?`<h3>個人紀錄</h3><ul>${p.memories.map(m=>`<li>${esc(m)}</li>`).join('')}</ul>`:'');
  return heading('旅伴手札','夥伴會與你一起成長。武器、術法和信仰不受固定職業限制。')+
  `<div class="br-party-layout"><aside class="br-folio-sheet"><p class="br-kicker">同行者</p><h2>夥伴名冊</h2><div class="br-roster">${roster.map(c=>`<button class="br-roster-entry" data-person="${esc(c.id)}" data-focus-key="person:${esc(c.id)}" aria-pressed="${p.id===c.id}">${localImage(c.image,'','br-roster-img')}<span><strong>${esc(c.title)}</strong><small>Lv.${esc(c.level)} · ${esc(c.condition)}</small></span></button>`).join('')}</div>`+
   (model.formation?`<details data-log-id="party:formation" class="br-roster-formation"><summary>查看與調整己方隊形</summary>${formation(model.formation)}</details>`:'')+`</aside><section class="br-folio-sheet br-person-sheet">${person(p)}${selectors}${details}</section></div>`;
 }
 function tripTimes(t:UiTrip):string {
  const time=t.timing;
  if(!time)return empty('目前沒有足夠的資訊可以估算返城時刻。');
  const reserving=Boolean(model.recovery);
  return `<div class="br-eta">${icon('clock')}<div><strong>預計返城</strong><span>${esc(range(time.eta,true))}</span><small>${reserving?'目前顯示最後已提交的狀態':'本地時間 · 隨行程更新'}</small></div></div>`+
    facts([{label:'出征時刻',value:localStamp(time.departedAtUtcMs)},{label:'預估剩餘',value:range(time.remaining)},...(t.safeReturn&&!t.safeReturn.disabledReason?[{label:'現在回頭約需',value:range(time.safeReturn)},{label:'現在回頭預計抵達',value:range(time.safeReturnEta,true)}]:[])])+
    (time.uncertainty?`<p class="br-caption">${esc(time.uncertainty)}</p>`:'')+
    (t.returnPath?.length?`<h3>剩餘返程路線</h3><ol class="br-route-string">${t.returnPath.map(r=>`<li>${esc(r)}</li>`).join('')}</ol>`:'');
 }
 function expedition():string {
  const t=model.trip;
  if(!t){
   const s=model.settlement;
   if(s)return heading('遠征結算','已完成返城，物資及成果不會重複發放。')+
     `<div class="br-settlement">${scene(s.image,'遠征返城插畫')}<section class="br-folio-sheet">${card({...s,image:undefined})}${s.returnedItems?.length?`<h3>帶回城庫</h3>${itemStacks(s.returnedItems)}`:''}${s.lostItems?.length?`<h3>未能帶回</h3>${itemStacks(s.lostItems)}`:''}<div class="br-actions">${nav('town','返回城鎮','town')}${nav('journal','回看遠征手札','journal')}${model.prep?planButton('規劃下一趟'):''}</div></section></div>`;
   return heading('隊伍待命','準備好就能選目的地，預估何時可以回來。')+
    `<section class="br-standby">${scene(model.town?.art,'隊伍在城鎮待命')}<div class="br-folio-sheet"><p class="br-kicker">尚未出征</p><h2>遠征手札等著寫下新一頁</h2><p>${esc(model.prep?.description??'先準備隊伍及物資，再挑選下一站。')}</p><div class="br-actions">${model.prep?planButton():''}${nav('party','管理隊伍','party')}${nav('map','查看地圖','map')}</div></div></section>`;
  }
  const partyCards=t.partyIds.flatMap(id=>model.people?.filter(p=>p.id===id)??[]);
  const live=t.recent.find(e=>e.battleRecap?.outcome==='ACTIVE')?.battleRecap;
  const latest=live?battleStory(live).last:undefined;
  const liveNames=live?.enemies.map(e=>e.name+' ×'+e.count).join('、');
  const liveLead=live?`<div class="br-live-combat"><strong>正在交戰：${esc(liveNames)}</strong><p>${esc(latest?.text??'雙方剛照面，等第一招分出結果。')}</p>${nav('journal','讀戰鬥紀錄','journal')}</div>`:'';
  return heading(t.title)+`<div class="br-trip"><section class="br-folio-sheet br-trip-story">`+
   `<div class="br-active-ribbon"><p class="br-kicker">正在書寫 · 遠征手札</p><h2>${esc(t.status)}</h2><p>${icon('map')} ${esc(t.location)}　${icon('clock')} 已過 ${esc(t.elapsed)}</p></div>`+
   (t.returnReason?`<p class="br-warning">${esc(t.returnReason)}</p>`:'')+
   liveLead+
   (!live&&t.activity?`<p>${esc(t.activity)}</p>`:'')+
   scene(t.art,'目前地點的水彩插畫')+
   (t.progress===undefined?'':`<label class="br-work">${esc(t.progressLabel??'目前進度')}<progress max="100" value="${int(t.progress)}"></progress></label>`)+
   (t.danger?`<p class="br-warning">${esc(t.danger)}</p>`:'')+
   (t.safeReturn?action(t.safeReturn):'')+
   `</section><aside class="br-folio-sheet br-trip-times"><p class="br-kicker">遠征計時</p><h2>何時能回來？</h2>${tripTimes(t)}</aside>`+
   panel('隊伍與物資',`<details class="br-team-details" ${(teamExpanded??desktopMedia.matches)?'open':''}><summary>查看隊員與補給</summary>${partyCards.map(person).join('')}${facts(t.supply)}${itemStacks(t.items)}${t.formation?formation({...t.formation,swap:undefined}):''}</details>`)+
   panel('遠征手札',log([...t.recent].reverse(),18)+nav('journal','查看完整日誌','journal'))+'</div>';
 }
 function journal():string {
  const archives=model.archive??[];
  const active=model.trip;
  const selected=archives.find(x=>x.id===archiveId)??(!active?archives[0]:undefined);
  const entries=[...(selected?.entries??active?.recent??[])].reverse().filter(x=>logFilter==='all'||x.kind===logFilter);
  const archiveButton=(x:UiArchive)=>`<button data-archive="${esc(x.id)}" data-focus-key="archive:${esc(x.id)}" aria-pressed="${selected?.id===x.id}">${esc(x.title)}${x.subtitle?`<small>${esc(x.subtitle)}</small>`:''}</button>`;
  return heading('遠征日誌','先讀冒險經過與戰局的轉折；想知道每一招怎麼打，再展開逐步戰報。')+`<div class="br-columns"><section class="br-panel br-journal-archive"><details data-log-id="journal:archive"><summary>切換遠征紀錄${archives.length?`（${archives.length} 趟已完成）`:''}</summary><div class="br-archive">${active?`<button data-archive="" aria-pressed="${!selected}">進行中的遠征</button>`:''}${archives.map(archiveButton).join('')}${!active&&!archives.length?empty('完成第一趟遠征後，紀錄就會出現在這裡。'):''}</div></details></section>${panel(selected?.title??'目前遠征',`<label class="br-filter">篩選 <select aria-label="篩選日誌" data-filter data-focus-key="journal:filter"><option value="all">所有紀錄</option>${Object.entries(kinds).map(([id,label])=>`<option value="${id}" ${logFilter===id?'selected':''}>${label}</option>`).join('')}</select></label>${log(entries,logLimit)}${entries.length>logLimit?'<button class="br-subtle" data-ui="more-log">載入更多紀錄</button>':''}`)}`+(model.chronicle?.length?panel('永久紀事',cards(model.chronicle,'')):'')+'</div>';
 }
 let skillMode:'local'|'catalog'='local',skillPage=0,skillQuery='',skillFamily='',skillSource='';
 function skillLibrary(s:NonNullable<GameView['services']>['learn']):string {
  if(!s?.learn)return '';
  const all=skillMode==='local'?s.learn.local:s.learn.catalog;
  const family=(c:UiCard)=>c.section??'其他';
  const source=(c:UiCard)=>c.sourceKind==='book'?'魔物掉落技能書':c.sourceKind==='mentor'?'導師傳授':c.sourceLabel??'';
  const families=[...new Set(all.map(family))];
  const sources=[...new Set(all.map(source).filter(Boolean))];
  const q=skillQuery.trim().toLocaleLowerCase();
  const matches=all.filter(c=>(!skillFamily||family(c)===skillFamily)&&(!skillSource||source(c)===skillSource)&&(!q||[c.title,c.subtitle,c.description,c.sourceLabel,family(c),source(c),...(c.facts??[]).map(f=>f.value)].some(v=>String(v??'').toLocaleLowerCase().includes(q))));
  const size=12, pages=Math.max(1,Math.ceil(matches.length/size)), page=Math.min(skillPage,pages-1);
  const options=(keys:string[],current:string)=>'<option value="">全部</option>'+keys.map(key=>`<option value="${esc(key)}" ${current===key?'selected':''}>${esc(key)}</option>`).join('');
  return `<section class="br-service-cover">${localImage(s.image,'','br-service-art')}${heading(s.title,s.lead)}</section>${nav('town','回到城鎮','town')}<section class="br-skill-library">
   <nav class="br-tabs" aria-label="技能來源範圍"><button data-skill-mode="local" data-focus-key="skill-mode:local" aria-pressed="${skillMode==='local'}">本鎮可學</button><button data-skill-mode="catalog" data-focus-key="skill-mode:catalog" aria-pressed="${skillMode==='catalog'}">技能圖鑑</button></nav>
   <p class="br-caption">${skillMode==='local'?'本鎮導師能教的技能，以及城庫有書可學的技能。':'查看導師與技能書來源。找到技能書後，到城庫選擇角色研習。'}</p>
   <div class="br-skill-filters">
    <label>搜尋技能<input data-skill-query data-focus-key="skill-query" type="search" value="${esc(skillQuery)}" placeholder="名稱、效果或已知來源"></label>
    <label>類別<select data-skill-filter="family" data-focus-key="skill-family">${options(families,skillFamily)}</select></label>
    ${sources.length>1?`<label>來源<select data-skill-filter="source" data-focus-key="skill-source">${options(sources,skillSource)}</select></label>`:''}
   </div>
   <p class="br-skill-count" tabindex="-1" role="status">${matches.length} 項${pages>1?` · 第 ${page+1}／${pages} 頁`:''}</p>
   <div class="br-skill-results">${matches.slice(page*size,(page+1)*size).map(c=>`<details class="br-skill-entry" data-log-id="skill:${esc(c.id)}"><summary>${localImage(c.image,'','br-object-icon')}<span><strong>${esc(c.title)}</strong><small>${esc(family(c))}${source(c)?' · '+esc(source(c)):''}</small></span></summary><div>${c.subtitle?`<p class="br-caption">${esc(c.subtitle)}</p>`:''}${c.sourceLabel&&!c.facts?.some(f=>f.label==='取得途徑')?`<p class="br-caption">${esc(c.sourceLabel)}</p>`:''}${c.description?`<p>${esc(c.description)}</p>`:''}${facts(c.facts)}${actions(c.actions)}</div></details>`).join('')||empty('找不到符合條件的技能。請試著清除搜尋或篩選。')}</div>
   ${pages>1?`<div class="br-skill-pages"><button class="br-subtle" data-skill-page="${page-1}" data-focus-key="skill-prev" ${page===0?'disabled':''}>上一頁</button><button class="br-button" data-skill-page="${page+1}" data-focus-key="skill-next" ${page===pages-1?'disabled':''}>下一頁</button></div>`:''}
  </section>`;
 }
 function page():string {
  if(route==='town')return town();
  if(route==='party')return party();
  if(route==='learn'&&model.services?.learn?.learn)return skillLibrary(model.services.learn);
  if(route==='shop'&&model.services?.shop?.shop){const shop=model.services.shop;return `<section class="br-service-cover br-market-cover">${localImage(shop.image,'','br-service-art')}${heading(shop.title,shop.lead)}</section>`+nav('town','回到城鎮','town')+shopPage(shop.shop!);}
  if(route==='map')return mapPage();
  if(route==='plan')return planPage();
  if(route==='expedition')return expedition();
  if(route==='journal')return journal();
  if(route==='settings')return heading('設定')+settings();
  if(route==='chronicle')return heading('圖鑑與世界紀事','只收錄你已遇到的生物與已證實的世界發現。')+cards(model.chronicle,'目前沒有已確認的發現。');
  if(route==='more')return heading('手札索引')+`<div class="br-actions">${nav('settings','設定與存檔','more')}${nav('chronicle','圖鑑與紀事','journal')}${(Object.entries(serviceNames) as [Service,[string,string,string]][]).filter(([key])=>model.services?.[key]).map(([k,[label,,glyph]])=>nav(k,label,glyph)).join('')}</div>`;
  const s=model.services?.[route];
  if(!s)return heading('城鎮服務')+empty('此頁目前無法使用。');
  const worn=route==='bag'?(model.people??[]).filter(p=>p.equipment?.length).map(p=>`<li><strong>${esc(p.title)}</strong><div>${p.equipment!.map(i=>`<span>${itemImage(i.image)}${esc(i.title)}${quality(i)}</span>`).join('')}</div></li>`).join(''):'';
  const groups=[...new Set(s.cards.flatMap(c=>c.section?[c.section]:[]))];
  return `<section class="br-service-cover">${localImage(s.image,'','br-service-art')}${heading(s.title,s.lead)}</section>`+
   `<div class="br-service-tools">${nav('town','回到城鎮','town')}${route==='bag'?'<button class="br-nav" data-ui="open-gear">角色裝備欄</button>':''}${s.cards.length>5?`<label>搜尋本頁<input type="search" data-service-search data-focus-key="service-search" placeholder="輸入名稱或說明" value="${esc(searchText)}"></label>`:''}
   ${groups.length>1?`<label>分類<select data-service-filter data-focus-key="service-filter"><option value="">全部</option>${groups.map(k=>`<option value="${esc(k)}" ${groupFilter===k?'selected':''}>${esc(k)}</option>`).join('')}</select></label>`:''}</div>${worn?`<section class="br-bag-worn" aria-label="角色已穿戴"><h2>角色已穿戴</h2><ul>${worn}</ul><p class="br-caption">這裡只供查看。要換裝請開啟角色裝備欄。</p></section>`:''}<div data-service-list>${groupedCards(s.cards,'目前無符合條件的項目。')}</div>`;
 }
 function status():string{
  const recovery=model.recovery;
  return (notice?`<aside class="br-status is-${cls(noticeState)}" role="status">${esc(notice)}<button data-ui="dismiss" aria-label="關閉通知">×</button></aside>`:'')+
   (recovery?`<section class="br-recovery" aria-label="恢復狀況" ${recovery.busy?'aria-busy="true"':''}><h2>${esc(recovery.title)}</h2><p>${esc(recovery.description)}</p>${facts(recovery.facts)}${actions(recovery.actions)}</section>`:'');
 }
 function render(moveFocus=false,background=false):void {
  if(!alive)return;
  // Do not detach the popover or its touch target while a background tick arrives.
  // Explicit navigation and phase transitions still render immediately.
  if(background&&route==='plan'&&planStep===2&&stage.querySelector('[data-depth-picker][open]'))return;
  const a=document.activeElement;
  const key=a instanceof HTMLElement&&root.contains(a)?a.dataset.focusKey:undefined;
  const fieldValue=a instanceof HTMLInputElement&&root.contains(a)?{value:a.value,invalid:!a.validity.valid,start:a.type==='search'?a.selectionStart:null,end:a.type==='search'?a.selectionEnd:null}:undefined;
  const mapScroll=root.querySelector<HTMLElement>('[data-map-viewport]');
  const scroll=mapScroll?{left:mapScroll.scrollLeft,top:mapScroll.scrollTop}:undefined;
  const open=[...root.querySelectorAll<HTMLDetailsElement>('details[open][data-log-id]')].map(d=>d.dataset.logId);
  const activeDialog=draft?.form;
  actionMap=new Map();actionSequence=0;
  root.classList.toggle('br-large',enlarged);root.classList.toggle('br-reduced',reduced);
  let markup:string;
  if(model.phase==='play'){
   markup=`<a class="br-skip" href="#br-content">跳至主要內容</a><div class="br-shell is-game"><header class="br-header"><div class="br-brand">${icon('compass')}<div><strong>異界遠征錄</strong><small>Beyondrealm Chronicles</small></div></div><div class="br-world">${model.worldDay?`<span>${esc(model.worldDay)}</span>`:''}${model.currency?`<span>${esc(model.currency)}</span>`:''}</div>${nav('more','更多','more','is-more',route==='more'||route==='settings')}</header><nav class="br-main-nav" aria-label="主要頁面"><p class="br-nav-label">遠征手札</p>${major.map(([k,label,glyph])=>nav(k,label,glyph,'',k===route||k==='expedition'&&route==='plan')).join('')}<div class="br-nav-extra">${nav('quests',model.trip?'任務進度':'冒險者工會','journal','',route==='quests')}${nav('bag','裝備物資','shop','',route==='bag')}${nav('chronicle','紀事','journal','',route==='chronicle')}</div></nav><div class="br-live">${model.trip?nav('expedition',model.trip.status+' · '+model.trip.location,'trip','is-resume'):`<span>${icon('compass')} 隊伍待命</span>`}<span class="br-save">${esc(model.saveStatus??'')}</span></div><div class="br-notices">${status()}</div><main class="br-content view-${route}" id="br-content" aria-labelledby="br-page-title">${page()}</main><footer>Beyondrealm Chronicles · ${esc(model.version)} · 原型存檔</footer></div>`;
  } else if(model.phase==='title')markup=`<div class="br-shell">${status()}${title()}</div>`;
  else markup=`<main id="br-content" class="br-title"><div class="br-title-sheet">${icon('compass')}${heading(model.phase==='loading'?'正在開啟遠征手札':'無法開啟遊戲',model.phaseMessage??(model.phase==='loading'?'正在讀取本機存檔。':'請重新開啟遊戲或檢查瀏覽器儲存設定。'))}${status()}${actions(model.titleActions)}</div></main>`;
  // Leave the native advanced controls mounted on clock ticks that don't change the setup.
  if(background&&route==='plan'&&planStep===2&&markup===shownMarkup)return;
  stage.innerHTML=shownMarkup=markup;
  if(route==='plan')renderEstimate();
  mobileMeasure.disconnect();
  for (const bar of stage.querySelectorAll('.br-main-nav,.br-plan-footer.is-final'))mobileMeasure.observe(bar);
  for(const d of root.querySelectorAll<HTMLDetailsElement>('details[data-log-id]')) if(open.includes(d.dataset.logId))d.open=true;
  const newScroll=root.querySelector<HTMLElement>('[data-map-viewport]');
  if(scroll&&newScroll){newScroll.scrollLeft=scroll.left;newScroll.scrollTop=scroll.top;}
  if(activeDialog){ /* Keep dialog text, focus and validation intact while worker updates arrive. */ }
  else if(moveFocus)root.querySelector<HTMLElement>('#br-page-title')?.focus();
  else if(key){
   const el=[...root.querySelectorAll<HTMLElement>('[data-focus-key]')].find(node=>node.dataset.focusKey===key);
   el?.focus({preventScroll:true});
   if(el instanceof HTMLInputElement&&fieldValue&&(el.type==='search'||el.type==='number'&&fieldValue.invalid)){
    el.value=fieldValue.value;if(fieldValue.start!==null&&fieldValue.end!==null)el.setSelectionRange(fieldValue.start,fieldValue.end);
   }
  }
 }
 function fields(data:readonly UiField[]|undefined,planner=false):string {
  return (data??[]).map(f=>{
   const name=`name="${esc(f.key)}" ${planner?`data-focus-key="plan-field:${esc(f.key)}"`:""}`;
   let html:string;
   if(f.kind==='select')html=`<select ${name}>${f.options.map(o=>`<option value="${esc(o.value)}" ${f.value===o.value?'selected':''}>${esc(o.label)}</option>`).join('')}</select>`;
   else if(f.kind==='boolean')html=`<input type="checkbox" ${name} ${f.value?'checked':''}>`;
   else if(f.kind==='number')html=`<input type="number" step="1" ${name} value="${esc(f.value??f.min??1)}" ${f.min!==undefined?`min="${esc(f.min)}"`:''} ${f.max!==undefined?`max="${esc(f.max)}"`:''} required>`;
   else html=`<input type="text" ${name} value="${esc(f.value)}" ${f.maxLength?`maxlength="${esc(f.maxLength)}"`:''} ${f.required?'required':''} autocomplete="off">`;
   return `<label class="br-field"><span>${esc(f.label)}</span>${html}</label>`;
  }).join('');
 }
 function openAction(act:UiAction,returnFocus?:HTMLElement,reuseId?:string):void {
  if(pending||draft||act.disabledReason)return;
  if(act.type==='OPEN_PLAN'){openPlan(typeof act.args?.destination==='string'?act.args.destination:undefined);return;}
  if(act.type==='OPEN_REGION_MAP'){regionMapId=typeof act.args?.destination==='string'?act.args.destination:undefined;mapMode='dungeon';mapZoom=1;selectedNode=undefined;move('map');return;}
  if(act.type==='depart'&&route!=='plan'){openPlan(typeof act.args?.region==='string'?act.args.region:undefined);return;}
  const id=reuseId??crypto.randomUUID();
  draft={action:act,id,title:act.label,returnFocus};
  if(!act.confirm&&!act.fields?.length){void submit(act.args??{});return;}
  const d=document.createElement('dialog');
  d.className='br-dialog';d.setAttribute('aria-labelledby','br-dialog-title');
  d.innerHTML=`<form><h2 id="br-dialog-title">${esc(act.label)}</h2>${act.type==='new-game'?`<div class="br-hero-preview">${localImage(model.heroPreview?.image??'./art/portraits/hero.webp','','br-portrait')}<div><h3>${esc(model.heroPreview?.title??'林舟')}</h3><p>一位流落異界的現代旅人。先在城鎮找到落腳處，再去看看世界的另一面。</p>${facts(model.heroPreview?.facts)}</div></div>`:''}${act.confirm?`<p>${esc(act.confirm)}</p>`:''}${fields(act.fields)}<div class="br-dialog-actions"><button class="br-subtle" type="button" data-ui="close-dialog">取消</button><button class="br-button ${act.danger?'is-danger':''}" type="submit">${esc(act.label.startsWith('確認')?act.label:'確認'+act.label)}</button></div><p class="br-dialog-status" role="status"></p></form>`;
  draft.form=d;root.append(d);
  const quote=route==='shop'?model.services?.shop?.shop:undefined;
  const offer=quote?.[shopMode].find(o=>o.action.type===act.type&&intentKey(o.action.type,o.action.args??{})===intentKey(act.type,act.args??{}));
  const unit=offer?.unitPrice??act.args?.unit;
  if(typeof unit==='number'&&Number.isSafeInteger(unit)&&unit>=0){
   const quantity=d.querySelector<HTMLInputElement>('input[type="number"][name="quantity"]');
   if(quantity){
    const total=document.createElement('p');
    total.className='br-quote-total';total.setAttribute('role','status');
    const show=()=>{const n=quantity.valueAsNumber;total.textContent=quantity.validity.valid&&Number.isSafeInteger(n)&&n>0?`${act.type==='sell'?'可收取':'需支付'} ${n*unit} 銀幣${quote?` · 成交後銀幣 ${quote.silver+(act.type==='sell'?1:-1)*n*unit} 銀幣`:''}`:'請輸入有效件數。';};
    quantity.addEventListener('input',show);quantity.closest('label')?.after(total);show();
   }
  }
  d.addEventListener('cancel',e=>{e.preventDefault();if(!pending)closeDialog();});
  d.querySelector('form')?.addEventListener('submit',e=>{
   e.preventDefault();if(pending||!draft)return;
   const form=e.currentTarget as HTMLFormElement, data=new FormData(form), args:Record<string,UiValue>={...(act.args??{})};
   for(const f of act.fields??[]) {
    if(f.kind==='boolean')args[f.key]=data.has(f.key);
    else if(f.kind==='number'){const n=Number(data.get(f.key));if(!Number.isSafeInteger(n))return;args[f.key]=n;}
    else args[f.key]=String(data.get(f.key)??'');
   }
   void submit(args);
  });
  d.showModal();
  (d.querySelector<HTMLElement>('.br-field input,.br-field select')??d.querySelector<HTMLElement>('[data-ui="close-dialog"]'))?.focus();
 }
 function closeDialog():void {
  const previous=draft;draft=undefined;previous?.form?.close();previous?.form?.remove();
  if(previous?.returnFocus?.isConnected)previous.returnFocus.focus({preventScroll:true});
 }
 async function submit(args:UiArgs):Promise<void> {
  if(!draft||pending)return;
  const job=draft, key=intentKey(job.action.type,args); job.id=unconfirmed.get(key)??job.id; unconfirmed.set(key,job.id); pending=true;notice='正在送出操作，尚未確認保存。';noticeState='info';
  job.form?.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=true);
  const ds=job.form?.querySelector<HTMLElement>('.br-dialog-status');if(ds)ds.textContent=notice;
  render();
  try {
   const reply=await port.command({intentId:job.id,type:job.action.type,args});
   if(!alive)return;
   if(reply.status!=='pending')unconfirmed.delete(key);
   if(reply.status==='committed'&&job.action.type==='depart'&&destination)localStorageSafe('br-plan-draft-v2:'+destination,JSON.stringify(planDraft));
   notice=reply.message;noticeState=reply.status==='committed'?'good':reply.status==='pending'?'info':'warn';
   closeDialog();
  } catch(err:unknown) {
   notice='無法確認操作結果，請重試同一筆。';noticeState='warn';
   if(err instanceof Error&&err.message)notice+=' '+err.message;
   if(ds)ds.textContent=notice;
   if(!job.form){draft=undefined; const retry:UiAction={...job.action,confirm:'重送同一筆操作，不產生新的操作編號。',args}; pending=false; openAction(retry,undefined,job.id); }
  } finally {
   pending=false;job.form?.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=false);render();
  }
 }
 function swapSlots(from:number,to:number,target:HTMLElement):void {
  const f=model.formation;
  if (!f?.swap || f.swap.disabledReason || from===to || !Number.isInteger(from) || !Number.isInteger(to) || from<0 || to<0 || from>8 || to>8 || (!f.slots[from]&&!f.slots[to])) {render();return;}
  selectedSlot=undefined;
  openAction({...f.swap,args:{...(f.swap.args??{}),from,to}},target);
 }
 let draggingSlot:number|undefined;
 function dragStart(e:DragEvent):void {
  const cell=e.target instanceof Element?e.target.closest<HTMLElement>('[data-slot][draggable=true]'):null;
  if(!cell||!e.dataTransfer)return;
  draggingSlot=Number(cell.dataset.slot);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(draggingSlot));
 }
 function dragOver(e:DragEvent):void {
  if(draggingSlot!==undefined&&e.target instanceof Element&&e.target.closest('[data-slot]')){e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';}
 }
 function dragDrop(e:DragEvent):void {
  const cell=e.target instanceof Element?e.target.closest<HTMLElement>('[data-slot]'):null;
  if(!cell||draggingSlot===undefined)return;
  e.preventDefault();const from=draggingSlot;draggingSlot=undefined;swapSlots(from,Number(cell.dataset.slot),cell);
 }
 function dragEnd():void {draggingSlot=undefined;}
 function updateViewport():void {if(teamExpanded===undefined&&route==='expedition'&&model.trip)render();}
 function currentGraph():UiGraph|undefined {return mapMode==='dungeon'?(regionMapId?model.regionMaps?.[regionMapId]:undefined)??model.dungeonMap:model.worldMap;}
 function move(next:UiRoute):void {if(route!==next){if(next==='shop')shopMode='buy';if(next==='learn'){skillMode='local';skillPage=0;skillQuery='';skillFamily='';skillSource='';}searchText='';groupFilter='';if(!pending&&noticeState==='good')notice='';}route=next;selectedSlot=undefined;render(true);window.scrollTo(0,0);}
 async function download():Promise<void>{
  if(!port.exportSave||pending)return;
  pending=true;
  try {const b=await port.exportSave();const url=URL.createObjectURL(b);const a=document.createElement('a');a.href=url;a.download='Beyondrealm-Chronicles-backup.brc';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice='已準備備份下載。';noticeState='good';}
  catch(e){notice=e instanceof Error?e.message:'無法匯出備份。';noticeState='warn';}
  finally{pending=false;render();}
 }
 function plannerInput(e:Event):void {
  if(!(e.target instanceof HTMLInputElement))return;
  if(e.target.hasAttribute('data-skill-query')){if(e instanceof InputEvent&&e.isComposing)return;skillQuery=e.target.value;skillPage=0;render();return;}
  if(e.target.hasAttribute('data-service-search')){searchText=e.target.value;render();return;}
  if(e.target.type==='number')changePlannerField(e.target);
 }
 function click(e:MouseEvent):void {
  if(!(e.target instanceof Element))return;
  const mapSummary=e.target.closest<HTMLElement>('details.br-map-index>summary');
  if(mapSummary?.parentElement instanceof HTMLDetailsElement){mapIndexOpen=!mapSummary.parentElement.open;return;}
  const planSummary=e.target.closest<HTMLElement>('details.br-plan-advanced>summary,details.br-plan-formation>summary');
  if(planSummary?.parentElement instanceof HTMLDetailsElement){
   if(planSummary.parentElement.classList.contains('br-plan-advanced'))planAdvanced=!planSummary.parentElement.open;
   else planFormation=!planSummary.parentElement.open;
   return;
  }
  const summary=e.target.closest<HTMLElement>('.br-team-details > summary');
  if(summary?.parentElement instanceof HTMLDetailsElement){teamExpanded=!summary.parentElement.open;return;}
  const b=e.target.closest<HTMLElement>('button');if(!b||!root.contains(b))return;
  const d=b.dataset;
  if(d.planOpen!==undefined){openPlan(d.planOpen||undefined);return;}
  if(d.planDepth!==undefined){
   const field=plannerConfig()?.data.find(f=>f.key==='depth');
   if(field?.kind==='select'&&field.options.some(o=>o.value===d.planDepth)){
    if(field.value!==d.planDepth){planDraft={...planDraft,depth:d.planDepth};render();schedulePlanPreview();}
    else b.closest<HTMLDetailsElement>('[data-depth-picker]')!.open=false;
    root.querySelector<HTMLElement>('[data-depth-picker] > summary')?.focus({preventScroll:true});
   }
   return;
  }
  if(d.planPreset){
   const depth=plannerConfig()?.data.find(f=>f.key==='depth'&&f.kind==='select');
   planDraft={...planDraft,purpose:d.planPreset,...(depth?.kind==='select'&&d.planPreset==='CHALLENGE'?{depth:depth.options.at(-1)?.value??'1'}:{})};
   render();schedulePlanPreview();return;
  }
  if(d.planStep){
   const next=Number(d.planStep);
   if(next===3){
    const form=root.querySelector<HTMLFormElement>('[data-plan-form]');
    if(form&&!form.checkValidity()){
     const bad=form.querySelector<HTMLElement>(':invalid')?.closest<HTMLDetailsElement>('details');
     if(bad){bad.open=true;planAdvanced=true;}
     form.reportValidity();return;
    }
   }
   planStep=next;render(true);window.scrollTo(0,0);if(next>1)schedulePlanPreview();return;
  }
  if(d.ui==='refresh-plan'){schedulePlanPreview();return;}
  if(d.ui==='launch'){
   const act=plannerAction(),values=plannerConfig();
   if(act&&values&&preview&&previewStatus==='ready'&&!preview.blockedReason&&!model.recovery?.busy&&!model.recovery?.actions?.length)
    openAction({...act,label:'正式出征',args:values.args,fields:undefined,confirm:`預估返城：${range(preview.eta,true)}。一旦出發，將依這份計畫鎖定隊伍與補給。`},b);
   return;
  }
  if(d.skillMode==='local'||d.skillMode==='catalog'){skillMode=d.skillMode;skillPage=0;skillFamily='';skillSource='';render();return;}
  if(d.skillPage!==undefined){skillPage=Math.max(0,Number(d.skillPage)||0);render();const count=root.querySelector<HTMLElement>('.br-skill-count');count?.focus({preventScroll:true});count?.scrollIntoView({block:'center'});return;}
  if(d.route){move(d.route as UiRoute);return;}
  if(d.action!==undefined){const a=actionMap.get(d.action);if(a)openAction(a,b);return;}
  if(d.gearSlot!==undefined){selectedGear=d.gearSlot;render();return;}
  if(d.shopMode==='buy'||d.shopMode==='sell'){shopMode=d.shopMode;searchText='';groupFilter='';render();return;}
  if(d.ui==='open-gear'){personTab='gear';move('party');return;}
  if(d.person!==undefined){selectedPerson=d.person;selectedGear=undefined;personTab='overview';render();if(!desktopMedia.matches)root.querySelector('.br-person-sheet')?.scrollIntoView({block:'start'});return;}
  if(d.personTab){personTab=d.personTab;render();return;}
  if(d.map==='world'||d.map==='dungeon'){mapMode=d.map;regionMapId=undefined;mapZoom=1;selectedNode=undefined;render();return;}
  if(d.regionMap){mapMode='dungeon';regionMapId=d.regionMap;mapZoom=1;selectedNode=undefined;render();return;}
  if(d.zoom){
   if(d.zoom==='map-top'){root.querySelector('[data-map-viewport]')?.scrollIntoView({block:'center'});return;}
   const viewport=root.querySelector<HTMLElement>('[data-map-viewport]');
   const cx=viewport?(viewport.scrollLeft+viewport.clientWidth/2)/viewport.scrollWidth:.5;
   const cy=viewport?(viewport.scrollTop+viewport.clientHeight/2)/viewport.scrollHeight:.5;
   if(d.zoom==='locate')selectedNode=currentGraph()?.nodes.find(n=>n.current)?.id;
   else if(d.zoom==='home')mapZoom=1;
   else mapZoom=Math.max(1,Math.min(2,mapZoom+(d.zoom==='in'?.25:-.25)));
   render();
   const next=root.querySelector<HTMLElement>('[data-map-viewport]');
   if(d.zoom==='locate')root.querySelector('.br-map-point.is-current')?.scrollIntoView({block:'center',inline:'center'});
   else if(next){next.scrollLeft=cx*next.scrollWidth-next.clientWidth/2;next.scrollTop=cy*next.scrollHeight-next.clientHeight/2;}
   return;
  }
  if(d.node!==undefined){const n=currentGraph()?.nodes[Number(d.node)];if(n&&n.status!=='unknown'){selectedNode=n.id;render();if(!desktopMedia.matches){const detail=root.querySelector<HTMLElement>('.br-map-details');detail?.focus({preventScroll:true});detail?.scrollIntoView({block:'start'});}}return;}
  if(d.archive!==undefined){archiveId=d.archive||undefined;logLimit=30;render();return;}
  if(d.slot!==undefined) {
   const formationView=model.formation, i=Number(d.slot);
   if(!formationView?.swap)return;
   if(selectedSlot===undefined||selectedSlot===i){selectedSlot=selectedSlot===i?undefined:i;render();return;}
   const from=selectedSlot;selectedSlot=undefined;
   swapSlots(from,i,b);return;
  }
  if(d.ui==='dismiss'){notice='';render();}
  else if(d.ui==='close-dialog'&&!pending)closeDialog();
  else if(d.ui==='title-settings'){settingsOpen=!settingsOpen;render(true);}
  else if(d.ui==='more-log'){logLimit+=30;render();}
  else if(d.ui==='export')void download();
 }
 async function change(e:Event):Promise<void> {
  const el=e.target;
  if((el instanceof HTMLSelectElement||el instanceof HTMLInputElement)&&changePlannerField(el))return;
  if(el instanceof HTMLSelectElement&&el.dataset.skillFilter){if(el.dataset.skillFilter==='family')skillFamily=el.value;else skillSource=el.value;skillPage=0;render();return;}
  if(el instanceof HTMLSelectElement&&el.hasAttribute('data-service-filter')){groupFilter=el.value;render();return;}
  if(el instanceof HTMLSelectElement&&el.hasAttribute('data-filter')){logFilter=el.value as typeof logFilter;logLimit=30;render();return;}
  if(!(el instanceof HTMLInputElement))return;
  if(el.dataset.setting==='text'){enlarged=el.checked;localStorageSafe('br-ui-large',enlarged?'1':'0');render();}
  if(el.dataset.setting==='motion'){reduced=el.checked;localStorageSafe('br-ui-reduced',reduced?'1':'0');render();}
  if(el.hasAttribute('data-import')&&el.files?.[0]&&port.stageImport&&!pending){
   try {const file=el.files[0];if(file.size>32*1024*1024)throw Error('備份檔超過 32 MiB。');
    const staged=await port.stageImport(new Uint8Array(await file.arrayBuffer()));
    openAction({type:'IMPORT_BACKUP',args:{stagedId:staged.id},label:'匯入備份',confirm:staged.summary,danger:true},el);
   } catch(err){notice=err instanceof Error?err.message:'備份檢查失敗。';noticeState='warn';render();}
  }
 }
 desktopMedia.addEventListener('change',updateViewport);
 const closeDepthOnEscape=(event:KeyboardEvent)=>{
  if(event.key!=='Escape'||!(event.target instanceof Element))return;
  const picker=event.target.closest<HTMLDetailsElement>('[data-depth-picker][open]');
  if(!picker)return;
  event.preventDefault();picker.open=false;picker.querySelector('summary')?.focus({preventScroll:true});
 };
 root.addEventListener('keydown',closeDepthOnEscape);
 root.addEventListener('click',click);
 root.addEventListener('change',change);root.addEventListener('input',plannerInput);root.addEventListener('compositionend',plannerInput);
 root.addEventListener('dragstart',dragStart);root.addEventListener('dragover',dragOver);root.addEventListener('drop',dragDrop);root.addEventListener('dragend',dragEnd);
 const unsub=port.subscribe(next=>{
  if(!alive)return;
  const wasTrip=!!model.trip, previousSettlementId=model.settlement?.id;
  model=next;
  for(const receipt of next.commandResults??[])if(receipt.status!=='pending'){
   for(const [key,id] of unconfirmed)if(id===receipt.intentId){
    unconfirmed.delete(key);notice=receipt.message;noticeState=receipt.status==='committed'?'good':'warn';
   }
  }
  let transition=false;
  if(next.phase==='play'&&previousPhase!=='play'){route=next.trip?'expedition':'town';transition=true;if(!next.worldMap&&next.dungeonMap)mapMode='dungeon';}
  if(next.phase==='play'&&previousPhase==='play'&&!!next.trip!==wasTrip){
   if(next.trip&&route==='plan'&&destination)localStorageSafe('br-plan-draft-v2:'+destination,JSON.stringify(planDraft));
   const newlySettled=!!next.settlement&&next.settlement.id!==previousSettlementId;
   if(wasTrip&&!next.trip&&noticeState==='good')notice='';
   route=next.trip||newlySettled?'expedition':'town';transition=true;
  }
  previousPhase=next.phase;
  render(transition&&!draft?.form,!transition);
  if(transition)window.scrollTo(0,0);
 });
 render();
 return ()=>{alive=false;mobileMeasure.disconnect();unsub();desktopMedia.removeEventListener('change',updateViewport);root.removeEventListener('keydown',closeDepthOnEscape);root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('input',plannerInput);root.removeEventListener('compositionend',plannerInput);window.clearTimeout(previewTimer);root.removeEventListener('dragstart',dragStart);root.removeEventListener('dragover',dragOver);root.removeEventListener('drop',dragDrop);root.removeEventListener('dragend',dragEnd);closeDialog();root.replaceChildren();};
}
