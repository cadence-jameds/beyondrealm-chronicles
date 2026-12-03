import './style.css';
import type { GameView, Service, UiAction, UiArgs, UiArchive, UiCard, UiFact, UiField, UiFormation, UiGraph, UiLogEntry, UiPerson, UiPort, UiRoute, UiValue } from './model';
export * from './model';

const major: readonly [UiRoute, string, string][] = [
 ['town', '城鎮', 'town'], ['party', '隊伍', 'party'], ['map', '地圖', 'map'], ['expedition', '遠征', 'trip'], ['journal', '日誌', 'journal']
];
const serviceNames: Record<Service, [string, string, string]> = {
 recruit:['永久招募','招募可長期同行的夥伴','party'], shop:['商店','交易裝備及補給','shop'],
 heal:['醫療與休養','照護受傷與疲憊的隊員','heal'], learn:['技能與學習','跨領域修習與培養','learn'],
 quests:['委託','查看證據與交付任務物資','journal'], bag:['裝備與物資','檢視裝備、城庫與在途貨物','shop'],
 tactics:['戰術編輯','設定隊員自動行動的條件','trip']
};
const iconPaths: Readonly<Record<string,string>> = {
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
const kinds: Readonly<Record<UiLogEntry['kind'], string>> = {explore:'探索',battle:'遭遇',return:'返程',world:'紀事',loot:'物資'};
const nodeStates: Readonly<Record<string,string>> = {known:'已知',discovered:'已發現',clue:'已確認線索',surveyed:'已勘察',completed:'已完成'};
const esc = (x: unknown):string => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c] ?? c));
const int = (n:number,min=0,max=100):number => Number.isFinite(n)?Math.max(min,Math.min(max,n)):min;
const cls = (s:string)=>s.replace(/[^a-z0-9-]/gi,'');
function icon(key:string):string { return `<svg class="br-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[key] ?? iconPaths.compass}"/></svg>`; }
function localImage(path:string|undefined,alt:string,css:string):string {
 if(!path || !/^(?:\.\/|\/)?[\w.\-/]+\.(?:svg|png|webp|avif|jpe?g)$/i.test(path) || path.startsWith('//') || path.includes('..')) return '';
 return `<img class="${esc(css)}" src="${esc(path.startsWith('/') || path.startsWith('./') ? path : './'+path)}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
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
 let model:GameView={version:'',phase:'loading'}, route:UiRoute='town', previousPhase:GameView['phase']='loading';
 let selectedPerson:string|undefined, selectedNode:string|undefined, mapMode:'world'|'dungeon'='world', selectedSlot:number|undefined;
 let archiveId:string|undefined, logFilter:'all'|UiLogEntry['kind']='all', logLimit=30;
 let actionMap=new Map<string,UiAction>(), actionSequence=0, notice='', noticeState='info', pending=false, settingsOpen=false;
 let reduced = localStorageSafe('br-ui-reduced')==='1', enlarged=localStorageSafe('br-ui-large')==='1';
 let draft: { action: UiAction; id: string; title: string; form?: HTMLDialogElement; returnFocus?: HTMLElement } | undefined;
 const desktopMedia=window.matchMedia('(min-width: 721px)');
 let teamExpanded:boolean|undefined;
 let alive=true;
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
 function card(c:UiCard):string {
  return `<article class="br-card ${c.tone?'is-'+cls(c.tone):''}">${localImage(c.image,'','br-card-image')}<div><h3>${esc(c.title)}</h3>${c.subtitle?`<p class="br-meta">${esc(c.subtitle)}</p>`:''}${c.description?`<p>${esc(c.description)}</p>`:''}${facts(c.facts)}${actions(c.actions)}</div></article>`;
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
  const w=int(g.width??600,120,2200), h=int(g.height??400,120,2200);
  const known=new Map(g.nodes.filter(n=>n.status!=='unknown').map(n=>[n.id,n]));
  const cur = g.nodes.find(n=>n.id===selectedNode && n.status!=='unknown');
  const x=(value:number)=>int(value,2,w-2), y=(value:number)=>int(value,2,h-2);
  const lines=g.edges.map(e=>{
   const a=known.get(e.from), b=known.get(e.to); if(!a||!b)return '';
   return `<line class="${e.shortcut?'is-shortcut':''}" x1="${x(a.x)}" y1="${y(a.y)}" x2="${x(b.x)}" y2="${y(b.y)}"/>`;
  }).join('');
  return `<div class="br-map ${g.nodes.length>5?'is-dungeon':'is-world'}" style="--map-ratio:${w}/${h}">${localImage(g.image,'','br-map-image')}<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><g>${lines}</g></svg>${g.nodes.map((n,i)=>{
    const spot=`left:${x(n.x)*100/w}%;top:${y(n.y)*100/h}%`;
    return n.status==='unknown'?`<span class="br-map-point is-unknown" style="${spot}" aria-label="未知地點">?</span>`:`<button class="br-map-point is-${cls(n.status)} ${n.current?'is-current':''}" data-node="${i}" data-focus-key="node:${esc(n.id)}" style="${spot}" aria-pressed="${n.id===selectedNode}" aria-label="${esc(n.title+'，'+nodeStates[n.status]+(n.current?'，目前位置':''))}"><i aria-hidden="true">${n.current?'★':n.status==='completed'?'✓':'◇'}</i><span>${esc(n.title)}</span></button>`;
  }).join('')}</div><p class="br-map-key"><span>◇ 已知地點</span><span>★ 目前位置</span><span>✓ 已完成</span><span>┄ 已開通捷徑</span></p>${cur?panel(cur.title,card({...cur,title:nodeStates[cur.status]??'地圖紀錄'})):empty('選取已知節點，查看詳細資訊。')}`;
 }
 function log(entries:readonly UiLogEntry[],cut=entries.length):string {
  const visible=entries.slice(0,cut);
  if(!visible.length)return empty('沒有符合條件的日誌。');
  return `<ol class="br-log">${visible.map(l=>`<li class="log-${cls(l.kind)}"><div class="br-log-meta"><time>${esc(l.time)}</time><span>${kinds[l.kind]}</span></div><p>${esc(l.text)}</p>${l.detail?.length||l.tactics?.length?`<details data-log-id="${esc(l.id)}"><summary>查看詳細紀錄</summary>${l.detail?.length?`<h4>逐步戰報</h4><ol>${l.detail.map(line=>`<li>${esc(line)}</li>`).join('')}</ol>`:''}${l.tactics?.length?`<h4>戰術分析</h4><ul>${l.tactics.map(line=>`<li>${esc(line)}</li>`).join('')}</ul>`:''}</details>`:''}</li>`).join('')}</ol>`;
 }
 function title():string {
  return `<main class="br-title" id="br-content">${localImage(model.titleArt,'','br-title-art')}<div class="br-title-sheet">${icon('compass')}<p class="br-kicker">一頁一趟，寫下異界旅程</p><h1 id="br-page-title" tabindex="-1">異界遠征錄</h1><p class="br-brand-en">Beyondrealm Chronicles</p><p class="br-meta">${esc(model.version)} · 單機離線原型</p>${model.phaseMessage?`<p>${esc(model.phaseMessage)}</p>`:''}${settingsOpen?settings():`${actions(model.titleActions)}<button class="br-subtle" data-ui="title-settings">設定與存檔</button>`}</div></main>`;
 }
 function settings():string{
  return `<section class="br-settings"><h2>設定與存檔</h2>${facts([{label:'版本',value:model.version},{label:'存檔',value:model.saveStatus??'尚無確認資料'},{label:'離線',value:model.offlineStatus??'依本機啟動環境'}])}<label><input type="checkbox" data-setting="text" data-focus-key="settings:text" ${enlarged?'checked':''}> 放大介面文字</label><label><input type="checkbox" data-setting="motion" data-focus-key="settings:motion" ${reduced?'checked':''}> 減少動態</label><div class="br-actions">${port.exportSave?`<button class="br-button" data-ui="export" ${pending?'disabled':''}>匯出備份</button>`:''}${port.stageImport?`<label class="br-file br-button">檢查匯入備份<input type="file" accept=".json,.brc,application/json,application/octet-stream" data-import aria-label="選擇備份檔"></label>`:''}</div><p class="br-meta">匯入會先檢查，不會立即覆蓋既有進度。</p>${model.phase==='title'?'<button class="br-subtle" data-ui="title-settings">返回標題</button>':''}</section>`;
 }
 function mapPage():string {
  const graphData=mapMode==='dungeon'?model.dungeonMap:model.worldMap;
  return heading('旅途地圖','地圖只記錄隊伍已知的路。')+`<div class="br-tabs">${model.worldMap?`<button data-map="world" data-focus-key="map:world" aria-pressed="${mapMode==='world'}">世界</button>`:''}${model.dungeonMap?`<button data-map="dungeon" data-focus-key="map:dungeon" aria-pressed="${mapMode==='dungeon'}">邊境廢棄礦坑</button>`:''}</div>`+(graphData?graph(graphData):empty('尚未取得這一區域的地圖。'));
 }
 function town():string {
  const t=model.town;
  return heading(t?.name??'城鎮','現代旅人與他的夥伴，在異界寫下第一頁。')+
   scene(t?.art,'城鎮水彩全景')+(t?.lead?`<p class="br-town-lead">${esc(t.lead)}</p>`:'')+`<div class="br-columns">`+
   panel('城鎮服務',`<div class="br-services">${(Object.entries(serviceNames) as [Service,[string,string,string]][]).filter(([k])=>model.services?.[k]).map(([k,[label,desc,glyph]])=>`<div>${nav(k,label,glyph,'is-service')}<p>${esc(desc)}</p></div>`).join('')}</div>`)+
   panel('隊伍概況',facts(t?.summary)+cards(t?.jobs,'目前沒有進行中的城鎮工作。')+nav('expedition',model.trip?'查看遠征':'前往遠征整備','trip'))+'</div>';
 }
 function party():string {
  const roster=model.people??[], p=roster.find(x=>x.id===selectedPerson)??roster[0];
  return heading('隊伍與人物','主角與永久夥伴；武器和術法皆可跨領域修習。')+
   (p?`<div class="br-columns">${panel('夥伴名冊',`<div class="br-roster">${roster.map(c=>`<button class="br-roster-entry" data-person="${esc(c.id)}" data-focus-key="person:${esc(c.id)}" aria-pressed="${p.id===c.id}">${localImage(c.image,'','br-roster-img')}<span><strong>${esc(c.title)}</strong><small>Lv.${esc(c.level)} · ${esc(c.condition)}</small></span></button>`).join('')}</div>`)+
   (model.formation?panel('己方隊形',formation(model.formation)):'')}${panel('人物詳情',person(p)+facts([{label:'目前 EXP',value:p.exp??'未提供'},{label:'下級所需',value:p.nextExp??'未提供'},...(p.stats??[])])+actions(p.actions)+
    (p.talents?.length?`<h3>初始天賦</h3>${cards(p.talents,'')}`:'')+(p.equipment?.length?`<h3>裝備</h3>${cards(p.equipment,'')}`:'')+(p.proficiencies?.length?`<h3>熟練度</h3>${cards(p.proficiencies,'')}`:'')+(p.memories?.length?`<h3>重大經歷</h3><ul>${p.memories.map(m=>`<li>${esc(m)}</li>`).join('')}</ul>`:''))}</div>`:empty('名冊尚無可用人物。'));
 }
 function expedition():string {
  const t=model.trip;
  if(!t){
   const s=model.settlement;
   return heading(s?'遠征結算':'遠征整備',s?'隊伍已抵達城鎮。':'確認人員、目的、補給與返程策略，再出發。')+
    (s?panel('上一趟成果',card(s)+nav('town','返回城鎮','town')):'')+
    (model.prep?panel('下一趟遠征',(model.prep.description?`<p>${esc(model.prep.description)}</p>`:'')+facts(model.prep.facts)+(model.formation?formation(model.formation):'')+actions(model.prep.actions)):empty('目前還不能出發。'));
  }
  const partyCards=t.partyIds.flatMap(id=>model.people?.filter(p=>p.id===id)??[]);
  return heading(t.title)+`<div class="br-trip">${panel('目前狀態',facts([{label:'狀態',value:t.status},{label:'地點',value:t.location},{label:'遠征耗時',value:t.elapsed}])+
   (t.returnReason?`<p class="br-warning">${esc(t.returnReason)}</p>`:'')+scene(t.art,'已探索地點水彩插畫')+
   (t.progress===undefined?'':`<label class="br-work">${esc(t.progressLabel??'目前進度')}<progress max="100" value="${int(t.progress)}"></progress></label>`)+
   (t.safeReturn?action(t.safeReturn):''))}${panel('隊伍與物資',`<details class="br-team-details" ${(teamExpanded??desktopMedia.matches)?'open':''}><summary>查看隊員與補給</summary>${partyCards.map(person).join('')}${facts(t.supply)}${t.formation?formation({...t.formation,swap:undefined}):''}</details>`)}${panel('遠征手札',log([...t.recent].reverse(),20)+nav('journal','查看完整日誌','journal'))}</div>`;
 }
 function journal():string {
  const archives=model.archive??[];
  const active=model.trip;
  const selected=archives.find(x=>x.id===archiveId)??(!active?archives[0]:undefined);
  const entries=[...(selected?.entries??active?.recent??[])].reverse().filter(x=>logFilter==='all'||x.kind===logFilter);
  const archiveButton=(x:UiArchive)=>`<button data-archive="${esc(x.id)}" data-focus-key="archive:${esc(x.id)}" aria-pressed="${selected?.id===x.id}">${esc(x.title)}${x.subtitle?`<small>${esc(x.subtitle)}</small>`:''}</button>`;
  return heading('遠征日誌','先讀探索概要，需要時再展開逐步戰報與戰術分析。')+`<div class="br-columns">${panel('最近完成的遠征',`<div class="br-archive">${active?`<button data-archive="" aria-pressed="${!selected}">進行中的遠征</button>`:''}${archives.map(archiveButton).join('')}${!active&&!archives.length?empty('完成第一趟遠征後，紀錄就會出現在這裡。'):''}</div>`)}${panel(selected?.title??'目前遠征',`<label class="br-filter">篩選 <select aria-label="篩選日誌" data-filter data-focus-key="journal:filter"><option value="all">所有紀錄</option>${Object.entries(kinds).map(([id,label])=>`<option value="${id}" ${logFilter===id?'selected':''}>${label}</option>`).join('')}</select></label>${log(entries,logLimit)}${entries.length>logLimit?'<button class="br-subtle" data-ui="more-log">載入更多紀錄</button>':''}`)}`+(model.chronicle?.length?panel('永久紀事',cards(model.chronicle,'')):'')+'</div>';
 }
 function page():string {
  if(route==='town')return town();
  if(route==='party')return party();
  if(route==='map')return mapPage();
  if(route==='expedition')return expedition();
  if(route==='journal')return journal();
  if(route==='settings')return heading('設定')+settings();
  if(route==='more')return heading('更多')+`<div class="br-actions">${nav('settings','設定與存檔','more')}${(Object.entries(serviceNames) as [Service,[string,string,string]][]).filter(([key])=>model.services?.[key]).map(([k,[label,,glyph]])=>nav(k,label,glyph)).join('')}</div>`;
  const s=model.services?.[route];
  return s?heading(s.title,s.lead)+scene(s.image,s.title)+cards(s.cards,'目前無可操作項目。'):heading('城鎮服務')+empty('此頁目前無法使用。');
 }
 function status():string{
  const recovery=model.recovery;
  return (notice?`<aside class="br-status is-${cls(noticeState)}" role="status">${esc(notice)}<button data-ui="dismiss" aria-label="關閉通知">×</button></aside>`:'')+
   (recovery?`<section class="br-recovery" aria-label="恢復狀況" ${recovery.busy?'aria-busy="true"':''}><h2>${esc(recovery.title)}</h2><p>${esc(recovery.description)}</p>${facts(recovery.facts)}${actions(recovery.actions)}</section>`:'');
 }
 function render(moveFocus=false):void {
  if(!alive)return;
  const a=document.activeElement;
  const key=a instanceof HTMLElement&&root.contains(a)?a.dataset.focusKey:undefined;
  const open=[...root.querySelectorAll<HTMLDetailsElement>('details[open][data-log-id]')].map(d=>d.dataset.logId);
  const activeDialog=draft?.form;
  actionMap=new Map();actionSequence=0;
  root.classList.toggle('br-large',enlarged);root.classList.toggle('br-reduced',reduced);
  if(model.phase==='play'){
   stage.innerHTML=`<a class="br-skip" href="#br-content">跳至主要內容</a><div class="br-shell"><header class="br-header"><div class="br-brand">${icon('compass')}<div><strong>異界遠征錄</strong><small>Beyondrealm Chronicles</small></div></div><div class="br-world">${model.worldDay?`<span>${esc(model.worldDay)}</span>`:''}${model.currency?`<span>${esc(model.currency)}</span>`:''}</div>${nav('more','更多','more','is-more',route==='more'||route==='settings')}</header><nav class="br-main-nav" aria-label="主要頁面">${major.map(([k,label,glyph])=>nav(k,label,glyph,'',k===route)).join('')}</nav><div class="br-live">${model.trip?nav('expedition',model.trip.status+' · '+model.trip.location,'trip','is-resume'):`<span>${icon('compass')} 隊伍待命</span>`}<span class="br-save">${esc(model.saveStatus??'')}</span></div>${status()}<main class="br-content" id="br-content" aria-labelledby="br-page-title">${page()}</main><footer>Beyondrealm Chronicles · ${esc(model.version)} · 原型存檔</footer></div>`;
  } else if(model.phase==='title')stage.innerHTML=`<div class="br-shell">${status()}${title()}</div>`;
  else stage.innerHTML=`<main id="br-content" class="br-title"><div class="br-title-sheet">${icon('compass')}${heading(model.phase==='loading'?'正在開啟遠征手札':'無法開啟遊戲',model.phaseMessage??(model.phase==='loading'?'正在讀取本機存檔。':'請重新開啟遊戲或檢查瀏覽器儲存設定。'))}${status()}${actions(model.titleActions)}</div></main>`;
  for(const d of root.querySelectorAll<HTMLDetailsElement>('details[data-log-id]')) if(open.includes(d.dataset.logId))d.open=true;
  if(activeDialog){ /* Keep dialog text, focus and validation intact while worker updates arrive. */ }
  else if(moveFocus)root.querySelector<HTMLElement>('#br-page-title')?.focus();
  else if(key)[...root.querySelectorAll<HTMLElement>('[data-focus-key]')].find(el=>el.dataset.focusKey===key)?.focus({preventScroll:true});
 }
 function fields(data:readonly UiField[]|undefined):string {
  return (data??[]).map(f=>{
   const name=`name="${esc(f.key)}"`;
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
  const id=reuseId??crypto.randomUUID();
  draft={action:act,id,title:act.label,returnFocus};
  if(!act.confirm&&!act.fields?.length){void submit(act.args??{});return;}
  const d=document.createElement('dialog');
  d.className='br-dialog';d.setAttribute('aria-labelledby','br-dialog-title');
  d.innerHTML=`<form><h2 id="br-dialog-title">${esc(act.label)}</h2>${act.confirm?`<p>${esc(act.confirm)}</p>`:''}${fields(act.fields)}<div class="br-dialog-actions"><button class="br-subtle" type="button" data-ui="close-dialog">取消</button><button class="br-button ${act.danger?'is-danger':''}" type="submit">${esc(act.label.startsWith('確認')?act.label:'確認'+act.label)}</button></div><p class="br-dialog-status" role="status"></p></form>`;
  draft.form=d;root.append(d);
  const unit=act.args?.unit;
  if(typeof unit==='number'&&Number.isSafeInteger(unit)&&unit>=0){
   const quantity=d.querySelector<HTMLInputElement>('input[type="number"][name="quantity"]');
   if(quantity){
    const total=document.createElement('p');
    total.className='br-quote-total';total.setAttribute('role','status');
    const show=()=>{const n=quantity.valueAsNumber;total.textContent=Number.isSafeInteger(n)&&n>0?`本次總額：${n*unit} 銀幣`:'請輸入有效件數。';};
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
 function currentGraph():UiGraph|undefined {return mapMode==='dungeon'?model.dungeonMap:model.worldMap;}
 function move(next:UiRoute):void {route=next;selectedSlot=undefined;render(true);window.scrollTo(0,0);}
 async function download():Promise<void>{
  if(!port.exportSave||pending)return;
  pending=true;
  try {const b=await port.exportSave();const url=URL.createObjectURL(b);const a=document.createElement('a');a.href=url;a.download='Beyondrealm-Chronicles-backup.brc';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice='已準備備份下載。';noticeState='good';}
  catch(e){notice=e instanceof Error?e.message:'無法匯出備份。';noticeState='warn';}
  finally{pending=false;render();}
 }
 function click(e:MouseEvent):void {
  if(!(e.target instanceof Element))return;
  const summary=e.target.closest<HTMLElement>('.br-team-details > summary');
  if(summary?.parentElement instanceof HTMLDetailsElement){teamExpanded=!summary.parentElement.open;return;}
  const b=e.target.closest<HTMLElement>('button');if(!b||!root.contains(b))return;
  const d=b.dataset;
  if(d.route){move(d.route as UiRoute);return;}
  if(d.action!==undefined){const a=actionMap.get(d.action);if(a)openAction(a,b);return;}
  if(d.person!==undefined){selectedPerson=d.person;render();return;}
  if(d.map==='world'||d.map==='dungeon'){mapMode=d.map;selectedNode=undefined;render();return;}
  if(d.node!==undefined){const n=currentGraph()?.nodes[Number(d.node)];if(n&&n.status!=='unknown'){selectedNode=n.id;render();}return;}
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
 root.addEventListener('click',click);
 root.addEventListener('change',change);
 root.addEventListener('dragstart',dragStart);root.addEventListener('dragover',dragOver);root.addEventListener('drop',dragDrop);root.addEventListener('dragend',dragEnd);
 const unsub=port.subscribe(next=>{
  if(!alive)return;
  const wasTrip=!!model.trip;
  model=next;
  for(const receipt of next.commandResults??[])if(receipt.status!=='pending'){
   for(const [key,id] of unconfirmed)if(id===receipt.intentId){
    unconfirmed.delete(key);notice=receipt.message;noticeState=receipt.status==='committed'?'good':'warn';
   }
  }
  let transition=false;
  if(next.phase==='play'&&previousPhase!=='play'){route=next.trip?'expedition':'town';transition=true;if(!next.worldMap&&next.dungeonMap)mapMode='dungeon';}
  if(next.phase==='play'&&previousPhase==='play'&&(!!next.trip!==wasTrip)&&(next.trip||next.settlement)){route='expedition';transition=true;}
  previousPhase=next.phase;
  render(transition&&!draft?.form);
  if(transition)window.scrollTo(0,0);
 });
 render();
 return ()=>{alive=false;unsub();desktopMedia.removeEventListener('change',updateViewport);root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('dragstart',dragStart);root.removeEventListener('dragover',dragOver);root.removeEventListener('drop',dragDrop);root.removeEventListener('dragend',dragEnd);closeDialog();root.replaceChildren();};
}
