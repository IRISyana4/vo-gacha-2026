import {RARITIES,RATES,STORAGE_KEY,prepare,draw,sanitizeHoldings,addResults,sortVideos,filterCollection,sharedIds,shareUrl,viewLabel,highestRarity,PACK_GROUPS,PACK_PROGRESS_KEY,GROUP_PACK_IDS,preparePackPools,packAvailable,packSize,sanitizePackProgress,packCredits,nextPackMilestone,recordDraws,unlockPack,revealDuration,WELCOME_WAIT_MS,welcomeSecondsRemaining,welcomeWasAccepted,saveWelcomeAcceptance,SHELF_KEY,SHELF_SIZE,sanitizeShelf,placeShelf,shelfShareUrl,sharedShelfIds} from './logic.js';
import {CHANNEL_ICONS} from './channel-icons.js';

const app=document.getElementById('app');
let catalog,ids,pools,packPools;
let packProgress={total:0,unlocked:[]},selectedPack='all',resultPack='all';
let holdings=Object.create(null);
let shelf=Array(SHELF_SIZE).fill(null),editingShelfSlot=null,shelfPickerLimit=48,shelfSaveError=false;
let canSave=true;
let results=[];
let screen='gacha';
let selectedChannel='all',selectedFormat='all',selectedRarity='all',sort='rarityDesc',limit=48;
let shared=null,sharedShelf=null,shareItems=[];
let busy=false,toastTimer;
let catalogReady=false,welcomeAccepted=false,welcomeDeadline=0,welcomeTimer;
const labels={'通常動画':'動画','Shorts':'Shorts','ライブ配信アーカイブ':'ライブ配信'};
const groups={'VOISING':['#dff4ff','#127ba5'],'いれいす':['#ffe6ef','#b65077'],'すたぽら':['#fff2d2','#9f7b21'],'クロノヴァ':['#ede5ff','#6a55b0'],'ブラフラ':['#dff2ee','#24786d']};
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const fmt=n=>Intl.NumberFormat('ja-JP').format(n);
const formattedDate=d=>d?d.replaceAll('-','/'):'公開日不明';
const totalOwned=()=>Object.keys(holdings).length;
const totalDrawn=()=>packProgress.total;
const pct=(x,n)=>n?100*x/n:0;
const owned=v=>holdings[v.id]||0;
const badge=r=>`<span class="rbadge r-${r}">${r}</span>`;
const thumbSrc=v=>`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`;
const fallbackThumbSrc=v=>`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`;
const youtubeIcon='<svg viewBox="0 0 28 20" width="26" height="20" aria-hidden="true" focusable="false"><rect x="0" y="0" width="28" height="20" rx="5" fill="#ff0033"/><path fill="white" d="M11 5.7 19 10l-8 4.3z"/></svg>';
const shareIcon='<svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true" focusable="false"><path d="M14.2 3.8 22 10.6l-7.8 6.7v-4.1C8.9 13.2 5.3 15 2 20c.9-8.3 5.9-12.4 12.2-12.5z" fill="currentColor"/></svg>';
const rarityCount=(r)=>pools[r].filter(v=>owned(v)).length;
const PACK_ART={all:{label:'全チャンネル',subtitle:'All Channels',mark:'♪',theme:'all'},ireisu:{label:'いれいす',subtitle:'Irregular Dice',mark:'🎲',theme:'ireisu'},starpola:{label:'すたぽら',subtitle:'StarLight PolaRis',mark:'🌟',theme:'starpola'},chronova:{label:'クロノヴァ',subtitle:'Chrono Reverse',mark:'⌛',theme:'chronova'},blackflap:{label:'ブラフラ',subtitle:'BLACK FLAP',mark:'🪽',theme:'blackflap'}};
const markButton=(value,selected)=>value===selected?'true':'false';

function toast(text){
 const el=document.getElementById('toast');
 el.textContent=text;el.classList.add('show');clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>el.classList.remove('show'),2700);
}
function save(){
 try{localStorage.setItem(STORAGE_KEY,JSON.stringify(holdings));localStorage.setItem(PACK_PROGRESS_KEY,JSON.stringify(packProgress));canSave=true;}
 catch{canSave=false;toast('保存できませんでした。この画面では引き続き遊べます。');}
}
function load(){
 try{
  const raw=localStorage.getItem(STORAGE_KEY);
  let oldHoldings={};try{oldHoldings=raw?JSON.parse(raw):{};}catch{}
  let oldProgress={};try{oldProgress=JSON.parse(localStorage.getItem(PACK_PROGRESS_KEY)||'{}');}catch{}
  holdings=sanitizeHoldings(oldHoldings,ids);
  packProgress=sanitizePackProgress(oldProgress,oldHoldings);
  if(selectedPack!=='all'&&!packProgress.unlocked.includes(selectedPack))selectedPack='all';
  let rawShelf=[];try{rawShelf=JSON.parse(localStorage.getItem(SHELF_KEY)||'[]');}catch{}
  shelf=sanitizeShelf(rawShelf,holdings,ids);
  save();
 }catch{canSave=false;holdings=Object.create(null);packProgress=sanitizePackProgress({},{});selectedPack='all';shelf=Array(SHELF_SIZE).fill(null);}
}
function navTo(view){
 if(!welcomeAccepted||busy)return;
 const cameFromShared=shared!==null;
 if(cameFromShared){history.replaceState(null,'',location.pathname);load();}
 screen=view;shared=null;sharedShelf=null;
 if(view==='collection')resetCollectionPaging();
 render();window.scrollTo({top:0,behavior:'instant'});
 if(view==='gacha'&&packCredits(packProgress)>0&&cameFromShared)openUnlock();
}
function updateNav(){
 document.querySelectorAll('[data-nav]').forEach(b=>{
  if(b.dataset.nav===screen&&shared===null)b.setAttribute('aria-current','page');
  else b.removeAttribute('aria-current');
 });
}
function progressBlock(n,all){
 return `<div class="progress-bar"><span style="width:${pct(n,all).toFixed(4)}%"></span></div>`;
}
function pageIntro(title,subtitle=''){
 return `<div class="page-intro"><div><h1>${title}</h1>${subtitle?`<p>${subtitle}</p>`:''}</div></div>`;
}
function thumb(v,alt=''){
 return `<div class="thumb-fallback"><span>▧</span>画像なし</div><img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${thumbSrc(v)}" data-fallback-src="${fallbackThumbSrc(v)}" alt="${esc(alt)}">`;
}
function videoCard(v,opt={}){
 const ch=catalog.channels[v.c],count=owned(v),locked=opt.locked===true,sharedView=opt.shared===true;
 if(locked){
  return `<article class="video-card locked r-${v.r}" aria-label="${v.r} 未獲得">
   <div class="card-band">${badge(v.r)}<span class="format-label">${labels[v.f]}</span></div>
   <div class="thumb-frame"><div class="locked-icon" aria-hidden="true">?</div></div>
   <div class="card-content"><div class="video-title">未獲得</div><div class="card-meta-group"><div class="channel-name">${esc(ch.name)}</div><div class="meta-row"><span>${formattedDate(v.d)}</span><span class="count">所持 0</span></div></div></div>
  </article>`;
 }
 const newLabel=opt.newVideo?'<span class="new-badge">NEW</span>':'';
 const resultView=opt.result||sharedView;
 return `<article class="video-card r-${v.r} ${opt.result&&v.r==='UR'?'result-splash':''}" style="--i:${opt.index||0}">
  <div class="card-band">${badge(v.r)}<span class="format-label">${labels[v.f]}</span></div>
  <div class="thumb-frame">${thumb(v,v.t)}${newLabel}</div>
  <div class="card-content">
   <h3 class="video-title">${esc(v.t)}</h3>
   <div class="card-meta-group">
    <p class="channel-name">${esc(ch.name)}</p>
    <div class="meta-row video-meta"><span>${viewLabel(v.v,v.m)}</span><span>${formattedDate(v.d)}</span></div>
    ${resultView?'':`<div class="meta-row"><span class="count">所持 ${fmt(count)} 本</span></div>`}
   </div>
   <div class="card-actions"><a class="secondary icon-action youtube-action" href="${esc(v.u)}" target="_blank" rel="noopener noreferrer" aria-label="YouTubeで視聴" title="YouTubeで視聴">${youtubeIcon}</a><button class="secondary icon-action small-share" data-action="share-one" data-id="${v.id}" aria-label="この動画を共有" title="この動画を共有">${shareIcon}</button></div>
  </div>
 </article>`;
}
function resultsPanel(){
 if(!results.length)return '';
 const count=results.length,best=highestRarity(results.map(x=>x.v));
 const samePack=selectedPack===resultPack;
 return `<section class="result-panel result-${best}" id="results" aria-label="ガチャ結果">
  <div class="results-header"><div><h2>${count===10?'10連の結果':'ガチャ結果'}</h2><p>${resultPack!=='all'?esc(PACK_ART[resultPack].label)+'パック・':''}${count}本獲得・${results.filter(x=>x.newVideo).length}本が初獲得</p></div><button class="secondary" data-action="share-all">結果を共有</button></div>
  <div class="results-grid ${count===1?'single':''}">${results.map((r,i)=>videoCard(r.v,{newVideo:r.newVideo,index:i,result:true})).join('')}</div>
  <div class="draw-controls" style="margin-top:18px"><button class="primary" data-action="draw" data-n="1"${!packAvailable(packPools[selectedPack])?' disabled':''}>${samePack?'もう1回引く':'1回引く'}</button><button class="primary pink" data-action="draw" data-n="10"${!packAvailable(packPools[selectedPack])?' disabled':''}>${samePack?'もう10連引く':'10連引く'}</button></div>
 </section>`;
}
function sidebar(){
 const a=totalOwned(),n=catalog.videos.length;
 return `<aside class="sidebar">
  <section class="info-panel"><div class="panel-heading"><h2>マイコレクション</h2><button class="minor-link" data-nav="collection">コレクションを開く</button></div>
  <div class="big-progress"><strong>${fmt(a)}</strong><span>/ ${fmt(n)} 種類</span></div>${progressBlock(a,n)}
  <div class="progress-detail"><span>コンプリート率</span><span>${pct(a,n).toFixed(1)}%</span></div>
  <div class="stat-line"><span>累計獲得数</span><strong>${fmt(totalDrawn())} 本</strong></div></section>
  <section class="info-panel"><div class="panel-heading"><h2>レアリティ別収集状況</h2></div><div class="rarity-list">${[...RARITIES].reverse().map(r=>`<div class="rarity-row">${badge(r)}<div class="track"><span style="width:${pct(rarityCount(r),pools[r].length).toFixed(3)}%"></span></div><span class="num">${fmt(rarityCount(r))} / ${fmt(pools[r].length)}</span></div>`).join('')}</div></section>
 </aside>`;
}
function packArtwork(id){
 const art=PACK_ART[id];
 return `<div class="pack ${art.theme}" aria-label="${esc(art.label)}パック"><span class="pack-seal"></span><span class="pack-emblem" aria-hidden="true">${art.mark}</span><div class="pack-title"><span>VO</span>ガチャ<span>2026</span></div><div class="pack-subtitle">-${esc(art.subtitle)}-</div><span class="pack-seal bottom"></span></div>`;
}
function packControls(){
 const credits=packCredits(packProgress),next=nextPackMilestone(packProgress);
 const choices=['all',...GROUP_PACK_IDS].map(id=>{
  const unlocked=id==='all'||packProgress.unlocked.includes(id),usable=unlocked&&packAvailable(packPools[id]);
  return `<button class="pack-tab ${PACK_ART[id].theme}" data-action="${unlocked?'pack-select':'pack-locked'}" data-pack="${id}" aria-pressed="${markButton(id,selectedPack)}" ${!usable&&(unlocked||!credits)?'disabled':''} aria-label="${esc(id==='all'?'全パック':PACK_ART[id].label)}${!unlocked?'（未解放）':!usable?'（抽選不可）':''}"><span aria-hidden="true" class="tab-mark">${unlocked?PACK_ART[id].mark:'<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="7" width="9" height="7" rx="1.5"/><path d="M5.5 7V4.7a2.5 2.5 0 0 1 5 0V7"/></svg>'}</span>${esc(id==='all'?'全パック':PACK_ART[id].label)}</button>`;
 }).join('');
 const progressHtml=packProgress.unlocked.length===GROUP_PACK_IDS.length?'':`<div class="pack-progress"><div class="pack-progress-text">${credits?`解放できるパック ${credits}個`:next?`次のパック解放まであと ${fmt(next-packProgress.total)} 本`:'解放待ち'}</div><button class="pack-unlock-button" data-action="open-unlock"${credits?'':' disabled'}>パック解放${credits?` (${credits})`:''}</button></div>`;
 return `<div class="pack-selector" aria-label="パック選択">${choices}</div>${progressHtml}`;
}
function renderGacha(){
 const pack=PACK_ART[selectedPack],pool=packPools[selectedPack],usable=packAvailable(pool);
 app.innerHTML=
 (canSave?'':'<div class="notice">ブラウザに保存できない状態です。画面を閉じると今回の記録が失われる可能性があります。</div>')+
 `<div class="gacha-layout">
 <section class="play-panel" aria-label="ガチャを引く">
  ${packControls()}
  <div class="pack-stage pack-theme ${pack.theme}">
   <span class="pack-badge">全 ${fmt(packSize(pool))} 本</span>
   <span class="spark s1">✦</span><span class="spark s2">✦</span><span class="spark s3">✦</span><span class="spark s4">✧</span>
   <div class="pack-stack"><div class="pack-shadow"></div><div class="pack-shadow right"></div>${packArtwork(selectedPack)}</div>
  </div>
  <div class="pack-caption"><h2>${selectedPack==='all'?'2026年動画ガチャ':esc(pack.label)+'限定ガチャ'}</h2></div>
  ${usable?'':'<div class="notice">このパックは全レアリティの候補がそろうまで抽選できません。</div>'}
  <div class="draw-controls"><button class="primary" data-action="draw" data-n="1"${usable?'':' disabled'}>1回引く</button><button class="primary pink" data-action="draw" data-n="10"${usable?'':' disabled'}>10連引く</button></div>
  <div class="odds" aria-label="レアリティ別排出率">${[...RARITIES].reverse().map(r=>`<div>${badge(r)} ${RATES[r]}%</div>`).join('')}</div>
 </section>
 ${resultsPanel()}
 ${sidebar()}</div>`;
}
function openUnlock(){
 if(!welcomeAccepted||shared!==null||busy||!packCredits(packProgress))return;
 const dialog=document.getElementById('unlockDialog');
 if(dialog.open)return;
 document.getElementById('unlockRemaining').textContent=`解放できるパック ${packCredits(packProgress)}個`;
 document.getElementById('unlockChoices').innerHTML=GROUP_PACK_IDS.map(id=>{
  const art=PACK_ART[id],unlocked=packProgress.unlocked.includes(id),available=packAvailable(packPools[id]);
  return `<button class="unlock-choice pack-theme ${art.theme}" data-action="unlock-pack" data-pack="${id}" ${unlocked||!available?'disabled':''}><span class="choice-mark" aria-hidden="true">${art.mark}</span><strong>${esc(art.label)}</strong><span class="choice-state">${unlocked?'解放済み':available?fmt(packSize(packPools[id]))+' 本':'抽選不可'}</span></button>`;
 }).join('');
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
}
function selectPack(id){
 if(busy||shared!==null||!(id==='all'||packProgress.unlocked.includes(id))||!packAvailable(packPools[id]))return;
 selectedPack=id;render();
}
function chooseUnlock(id){
 if(busy||shared!==null||!unlockPack(packProgress,id,packPools))return;
 selectedPack=id;save();document.getElementById('unlockDialog').close();render();window.scrollTo({top:0,behavior:'instant'});
 if(packCredits(packProgress)>0)openUnlock();
 else toast(PACK_ART[id].label+'パックを解放しました');
}
function channelSymbol(ch){
 if(ch.group==='VOISING')return 'VO';
 if(!ch.member){return ({'いれいす':'いれ','すたぽら':'すた','クロノヴァ':'CV','ブラフラ':'BF'})[ch.group]||ch.name.slice(0,2);}
 if(ch.sub==='サブ')return ch.name.includes('ASMR')?'ASMR':'料理';
 return ch.member.replace(/[\s-]/g,'').slice(0,3);
}
function channelChip(ch,i,all=false){
 const vs=all?catalog.videos:catalog.videos.filter(v=>v.c===i);
 const co=vs.filter(v=>owned(v)).length;
 const [bg,ink]=all?['#e5f6fc','#128cbd']:(groups[ch.group]||['#e7f3f8','#347b99']);
 const value=all?'all':String(i),label=all?'すべて':ch.name;
 const avatar=all?null:CHANNEL_ICONS[ch.url]?.image;
 return `<button class="channel-chip" data-action="channel" data-channel="${value}" aria-pressed="${markButton(value,selectedChannel)}" title="${esc(label)}"><span class="channel-circle" style="--avatar-bg:${bg};--avatar-ink:${ink}"><span class="avatar-fallback">${esc(all?'全':channelSymbol(ch))}</span>${avatar?`<img class="channel-avatar" src="${esc(avatar)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}</span><span class="channel-label">${esc(label)}</span><span class="channel-stat">${fmt(co)} / ${fmt(vs.length)}</span></button>`;
}
function resetCollectionPaging(){limit=48;}
function renderCollection(keepScroll=false){
 const prev=document.querySelector('.channel-strip')?.scrollLeft||0;
 const list=selectedChannel==='all'?catalog.videos:catalog.videos.filter(v=>String(v.c)===selectedChannel);
 const n=list.filter(v=>owned(v)).length;
 const filtered=filterCollection(list,selectedFormat,selectedRarity);
 const ordered=sortVideos(filtered,sort);
 const ch=selectedChannel==='all'?null:catalog.channels[Number(selectedChannel)];
 app.innerHTML=pageIntro('コレクション')+
 `<section class="collection-panel">
 <div class="collection-head"><div><h2>${esc(ch?ch.name:'全チャンネル')}</h2><div class="countline">${fmt(n)} / ${fmt(list.length)} 種類獲得</div></div><div class="progress-side"><strong>${pct(n,list.length).toFixed(1)}%</strong>${progressBlock(n,list.length)}</div></div>
 <div class="channel-strip" aria-label="チャンネル選択">${channelChip(null,-1,true)}${catalog.channels.map((c,i)=>channelChip(c,i)).join('')}</div>
 <div class="controls"><div class="filter-group" aria-label="動画形式">${[['all','すべて'],['通常動画','動画'],['Shorts','Shorts'],['ライブ配信アーカイブ','ライブ配信']].map(([f,l])=>`<button class="filter-button" data-action="format" data-format="${f}" aria-pressed="${markButton(f,selectedFormat)}">${l}</button>`).join('')}</div><div class="collection-selects"><label class="select-control" for="sortSelect"><span class="sort-caption">並べ替え</span><select id="sortSelect"><option value="rarityDesc"${sort==='rarityDesc'?' selected':''}>レアリティ 高い順</option><option value="rarityAsc"${sort==='rarityAsc'?' selected':''}>レアリティ 低い順</option><option value="dateDesc"${sort==='dateDesc'?' selected':''}>公開日 新しい順</option><option value="dateAsc"${sort==='dateAsc'?' selected':''}>公開日 古い順</option></select></label><label class="select-control rarity-filter" for="raritySelect">フィルター<select id="raritySelect" aria-label="レアリティの絞り込み"><option value="all"${selectedRarity==='all'?' selected':''}>すべて</option>${[...RARITIES].reverse().map(r=>`<option value="${r}"${selectedRarity===r?' selected':''}>${r}</option>`).join('')}</select></label></div></div>
 <div class="collection-count"><span>${fmt(filtered.length)} 本中 <span id="collectionVisibleCount">${fmt(Math.min(limit,filtered.length))}</span> 本表示</span><span>獲得済み ${fmt(filtered.filter(v=>owned(v)).length)} 本</span></div>
 <div class="collection-grid">${ordered.slice(0,limit).map(v=>videoCard(v,{locked:!owned(v)})).join('')}</div>
 ${filtered.length===0?'<p class="empty-message">条件に一致する動画はありません。</p>':''}
 ${limit<filtered.length?'<div class="load-more"><button class="secondary" data-action="more">もっと表示</button></div>':''}
 </section>`;
 if(keepScroll)document.querySelector('.channel-strip').scrollLeft=prev;
}
function renderShelf(){
 shelf=sanitizeShelf(shelf,holdings,ids);
 const decorated=shelf.filter(Boolean).length,ownedCount=totalOwned();
 app.innerHTML=
 `<section class="collection-panel shelf-panel">
  <div class="shelf-heading"><div><h1>メモリアル</h1><p>枠をタップして好きなカードを飾ろう。</p></div><div class="shelf-heading-actions"><span class="shelf-counter">${decorated} / ${SHELF_SIZE} 枚</span><button type="button" class="secondary icon-action shelf-share" data-action="share-shelf" aria-label="メモリアルを共有" title="メモリアルを共有"${decorated===0?' disabled':''}>${shareIcon}</button></div></div>
  <div class="shelf-grid">${shelf.map((id,i)=>{
   const v=ids.get(id);
   return v?`<button class="shelf-slot filled r-${v.r}" data-action="shelf-edit" data-slot="${i}" aria-label="${i+1}番目：${esc(v.t)}を変更"><span class="shelf-card-band">${badge(v.r)}<span class="shelf-edit-mark" aria-hidden="true">✎</span></span><span class="shelf-thumb thumb-frame">${thumb(v)}</span><span class="shelf-card-title">${esc(v.t)}</span></button>`:
    `<button class="shelf-slot empty" data-action="shelf-edit" data-slot="${i}" aria-label="${i+1}番目にカードを飾る"><span class="shelf-plus" aria-hidden="true">＋</span><span>カードを飾る</span></button>`;
  }).join('')}</div>
  ${ownedCount===0?'<p class="shelf-hint">ガチャで獲得したカードをここに飾れます。</p><button class="primary shelf-gacha" data-nav="gacha">ガチャを引く</button>':''}
  ${shelfSaveError?'<p class="notice">飾り棚を保存できません。ページを閉じると変更が失われることがあります。</p>':''}
 </section>`;
}
function refreshShelfChoices(){
 const list=document.getElementById('shelfChoices'),query=document.getElementById('shelfSearch').value.trim().toLocaleLowerCase('ja-JP');
 const all=sortVideos(catalog.videos.filter(v=>owned(v)), 'rarityDesc').filter(v=>!query||`${v.t} ${catalog.channels[v.c].name}`.toLocaleLowerCase('ja-JP').includes(query));
 const shown=all.slice(0,shelfPickerLimit);
 list.innerHTML=shown.length?shown.map(v=>{
  const placed=shelf.indexOf(v.id);
  const label=placed===editingShelfSlot?'配置中':placed>=0?`${placed+1}番目から移動`:'選択';
  return `<button class="shelf-choice" data-action="shelf-place" data-id="${v.id}" aria-label="${esc(v.t)}、${label}"><span class="shelf-choice-thumb thumb-frame">${thumb(v)}</span><span class="shelf-choice-info">${badge(v.r)}<span class="shelf-choice-title">${esc(v.t)}</span><span class="shelf-choice-channel">${esc(catalog.channels[v.c].name)}</span></span><span class="shelf-choice-state">${label}</span></button>`;
 }).join('')+(shown.length<all.length?'<button class="secondary shelf-choice-more" data-action="shelf-more">もっと表示</button>':''):'<p class="empty-message">'+(query?'一致する獲得済みカードはありません。':'まだ獲得したカードがありません。')+'</p>';
}
function openShelfPicker(slot){
 if(!welcomeAccepted||shared!==null||screen!=='shelf'||!Number.isInteger(slot)||slot<0||slot>=SHELF_SIZE)return;
 editingShelfSlot=slot;shelfPickerLimit=48;
 document.getElementById('shelfSearch').value='';
 document.getElementById('shelfDialogTitle').textContent=`${slot+1}番目に飾るカード`;
 document.getElementById('shelfRemove').hidden=!shelf[slot];
 refreshShelfChoices();
 const dialog=document.getElementById('shelfDialog');
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
 document.getElementById('shelfChoices').scrollTop=0;
}
function updateShelf(id){
 if(editingShelfSlot===null||screen!=='shelf'||shared!==null)return;
 const slot=editingShelfSlot,next=placeShelf(shelf,slot,id,holdings,ids);
 if(!next)return;
 shelf=next;
 try{localStorage.setItem(SHELF_KEY,JSON.stringify(shelf));shelfSaveError=false;}
 catch{shelfSaveError=true;toast('飾り棚を保存できませんでした');}
 const dialog=document.getElementById('shelfDialog');
 if(dialog.open)dialog.close();
 editingShelfSlot=null;renderShelf();
 app.querySelector(`[data-action="shelf-edit"][data-slot="${slot}"]`)?.focus({preventScroll:true});
}
function renderSharedShelf(){
 if(sharedShelf.length!==SHELF_SIZE){
  app.innerHTML='<div class="error-box"><h2>メモリアルを表示できません</h2><p>共有リンクが無効です。</p><button class="primary" data-nav="gacha">ガチャを引く</button></div>';return;
 }
 const decorated=sharedShelf.filter(Boolean).length;
 app.innerHTML=`<section class="collection-panel shelf-panel shared-shelf">
  <div class="shelf-heading"><div><h1>共有されたメモリアル</h1><p>カードをタップして動画を見られます。</p></div><span class="shelf-counter">${decorated} / ${SHELF_SIZE} 枚</span></div>
  <div class="shelf-grid">${sharedShelf.map((id,i)=>{
   const v=ids.get(id);
   return v?`<a class="shelf-slot filled r-${v.r}" href="${esc(v.u)}" target="_blank" rel="noopener noreferrer" aria-label="${i+1}番目：${esc(v.t)}を視聴"><span class="shelf-card-band">${badge(v.r)}${youtubeIcon}</span><span class="shelf-thumb thumb-frame">${thumb(v)}</span><span class="shelf-card-title">${esc(v.t)}</span></a>`:
   `<div class="shelf-slot empty" aria-label="${i+1}番目：空き枠">空き枠</div>`;
  }).join('')}</div>
  ${decorated===0?'<p class="shelf-hint">表示できる動画がありません。</p>':''}
  <button class="primary shelf-gacha" data-nav="gacha">自分もガチャを引く</button>
 </section>`;
}
function renderShared(){
 if(!shared.length){
  app.innerHTML='<div class="error-box"><h2>結果を表示できません</h2><p>共有リンクが無効か、動画が現在の一覧にない可能性があります。</p><button class="primary" data-nav="gacha">ガチャを引く</button></div>';return;
 }
 app.innerHTML=pageIntro('共有されたガチャ結果','VOガチャ2026で引いた動画')+
 `<section class="result-panel"><div class="results-header"><div><h2>${shared.length===10?'10連の結果':'ガチャ結果'}</h2><p>再生数・レアリティは最新のデータを表示しています。</p></div><button data-nav="gacha" class="primary">自分も引く</button></div><div class="results-grid ${shared.length===1?'single':''}">${shared.map((id,i)=>videoCard(ids.get(id),{shared:true,index:i})).join('')}</div></section>`;
}
function render(){
 updateNav();
 if(sharedShelf!==null){renderSharedShelf();return;}
 if(shared!==null){renderShared();return;}
 if(screen==='collection')renderCollection();else if(screen==='shelf')renderShelf();else renderGacha();
}
async function doDraw(n){
 if(!welcomeAccepted||busy||shared!==null||!packAvailable(packPools[selectedPack]))return;busy=true;
 document.querySelectorAll('[data-action="draw"],[data-action^="pack-"],[data-action="open-unlock"]').forEach(b=>b.disabled=true);
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 let reveal;
 try{
  const drawnFrom=selectedPack,pulled=draw(packPools[drawnFrom],n),duration=revealDuration(pulled,reduce),creditsBefore=packCredits(packProgress);
  if(duration){
   reveal=document.createElement('div');reveal.className='draw-reveal r-UR';reveal.setAttribute('aria-hidden','true');
   reveal.innerHTML=`<div class="reveal-rays"></div><div class="reveal-orbit"></div><div class="reveal-particles">${Array.from({length:16},(_,i)=>`<i style="--j:${i};--a:${i*360/16}deg"></i>`).join('')}</div><div class="reveal-center"><div class="reveal-pack">VO<span>2026</span></div><div class="reveal-rank">UR</div></div>`;
   document.body.append(reveal);await new Promise(r=>setTimeout(r,duration));
  }
  results=addResults(holdings,pulled);resultPack=drawnFrom;recordDraws(packProgress,n);save();busy=false;screen='gacha';
  reveal?.remove();render();
  requestAnimationFrame(()=>{
   document.getElementById('results')?.scrollIntoView({behavior:'instant',block:'start'});
   if(packCredits(packProgress)>creditsBefore)openUnlock();
  });
 }catch{reveal?.remove();busy=false;render();toast('抽選を開始できません。動画データをご確認ください。');}
}
function showShareDialog(title,description,message,url){
 document.getElementById('shareTitle').textContent=title;
 document.getElementById('shareDescription').textContent=description;
 document.getElementById('shareText').value=message+'\n'+url;
 document.getElementById('shareUrl').value=url;
 const dialog=document.getElementById('shareDialog');
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
}
function openShare(items){
 if(!items.length)return;
 shareItems=items;
 const url=shareUrl(location.href,items);
 const message=items.length===1?`VOガチャ2026で「${items[0].t}」を引きました！`:`VOガチャ2026で10連ガチャを引きました！`;
 showShareDialog('結果を共有','共有リンクから、引いた動画を見られます。',message,url);
}
function openShelfShare(){
 if(shared!==null||screen!=='shelf')return;
 const slots=sanitizeShelf(shelf,holdings,ids);
 if(!slots.some(Boolean))return;
 const url=shelfShareUrl(location.href,slots);
 showShareDialog('メモリアルを共有','共有リンクから、飾ったカードの並びを見られます。','VOガチャ2026のメモリアルにお気に入りの動画を飾りました！',url);
}
async function copyFrom(id){
 const el=document.getElementById(id);try{await navigator.clipboard.writeText(el.value);toast('コピーしました');}
 catch{el.focus();el.select();try{if(!document.execCommand('copy'))throw Error();toast('コピーしました');}catch{toast('テキストを選択してコピーしてください');}}
}
document.addEventListener('click',e=>{
 const nav=e.target.closest('[data-nav]');
 if(nav){navTo(nav.dataset.nav);return;}
 const button=e.target.closest('[data-action]');
 if(!button)return;
 switch(button.dataset.action){
 case 'draw':doDraw(Number(button.dataset.n));break;
 case 'pack-select':selectPack(button.dataset.pack);break;
 case 'pack-locked':case 'open-unlock':openUnlock();break;
 case 'unlock-pack':chooseUnlock(button.dataset.pack);break;
 case 'close-unlock':document.getElementById('unlockDialog').close();break;
 case 'channel':selectedChannel=button.dataset.channel;resetCollectionPaging();renderCollection(true);break;
 case 'format':selectedFormat=button.dataset.format;resetCollectionPaging();renderCollection(true);break;
 case 'more':{const current=window.scrollY;limit+=48;renderCollection(true);window.scrollTo({top:current,behavior:'instant'});break;}
 case 'shelf-edit':openShelfPicker(Number(button.dataset.slot));break;
 case 'shelf-close':document.getElementById('shelfDialog').close();editingShelfSlot=null;break;
 case 'shelf-place':updateShelf(button.dataset.id);break;
 case 'shelf-remove':updateShelf(null);break;
 case 'shelf-more':{const choices=document.getElementById('shelfChoices'),scroll=choices.scrollTop;shelfPickerLimit+=48;refreshShelfChoices();choices.scrollTop=scroll;break;}
 case 'share-shelf':openShelfShare();break;
 case 'share-one':{const v=ids.get(button.dataset.id);if(v)openShare([v]);break;}
 case 'share-all':openShare(results.map(x=>x.v));break;
 }
});
document.addEventListener('change',e=>{if(e.target.id==='sortSelect'){sort=e.target.value;resetCollectionPaging();renderCollection(true);}else if(e.target.id==='raritySelect'){selectedRarity=e.target.value;resetCollectionPaging();renderCollection(true);}});
document.addEventListener('error',e=>{
 const img=e.target;
 if(!(img instanceof HTMLImageElement))return;
 if(img.dataset.fallbackSrc){const url=img.dataset.fallbackSrc;delete img.dataset.fallbackSrc;img.classList.add('thumbnail-fallback');img.src=url;return;}
 img.style.visibility='hidden';
},true);
document.getElementById('shelfSearch').addEventListener('input',()=>{shelfPickerLimit=48;refreshShelfChoices();document.getElementById('shelfChoices').scrollTop=0;});
document.querySelector('[data-close-dialog]').addEventListener('click',()=>document.getElementById('shareDialog').close());
document.getElementById('copyShare').addEventListener('click',()=>copyFrom('shareText'));
document.getElementById('copyUrl').addEventListener('click',()=>copyFrom('shareUrl'));
document.getElementById('openX').addEventListener('click',()=>{
 const text=document.getElementById('shareText').value.split('\n')[0],link=document.getElementById('shareUrl').value;
 const u=new URL('https://twitter.com/intent/tweet');u.searchParams.set('text',text);u.searchParams.set('url',link);
 window.open(u.toString(),'_blank','noopener,noreferrer');
});
function showWelcome(){
 try{welcomeAccepted=welcomeWasAccepted(window.localStorage);}catch{welcomeAccepted=false;}
 const dialog=document.getElementById('welcomeDialog'),button=document.getElementById('welcomePlay'),count=document.getElementById('welcomeCountdown'),status=document.getElementById('welcomeReadyStatus'),info=document.getElementById('infoButton'),label=button.querySelector('.welcome-play-label');
 const background=[...document.querySelectorAll('body > header,body > main,body > nav,body > footer')];
 const modalSupported=typeof dialog.showModal==='function';
 const openDialog=()=>{if(dialog.open)return;if(modalSupported)dialog.showModal();else{dialog.setAttribute('open','');dialog.classList.add('welcome-fallback');}dialog.querySelector('.welcome-copy').scrollTop=0;};
 const closeDialog=()=>{if(modalSupported)dialog.close();else{dialog.removeAttribute('open');dialog.classList.remove('welcome-fallback');}background.forEach(e=>e.inert=false);};
 const keepOpen=()=>{if(!welcomeAccepted&&!dialog.open)openDialog();};
 dialog.addEventListener('cancel',e=>{if(!welcomeAccepted)e.preventDefault();});
 dialog.addEventListener('close',keepOpen);
 const blockEscape=e=>{if(!welcomeAccepted&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();}};
 info.addEventListener('click',()=>{
  if(!welcomeAccepted||dialog.open||busy)return;
  document.getElementById('infoScope').hidden=false;
  label.textContent='閉じる';button.disabled=false;count.hidden=true;status.textContent='';
  dialog.setAttribute('closedby','closerequest');
  openDialog();
 });
 button.addEventListener('click',()=>{
  if(welcomeAccepted){closeDialog();return;}
  if(welcomeSecondsRemaining(welcomeDeadline,performance.now())>0)return;
  clearInterval(welcomeTimer);welcomeAccepted=true;
  try{saveWelcomeAcceptance(window.localStorage);}catch{}
  document.removeEventListener('keydown',blockEscape,true);
  closeDialog();
  if(catalogReady&&shared===null&&packCredits(packProgress)>0)openUnlock();
 });
 if(welcomeAccepted)return;
 background.forEach(e=>e.inert=true);
 document.addEventListener('keydown',blockEscape,true);
 openDialog();
 welcomeDeadline=performance.now()+WELCOME_WAIT_MS;
 const update=()=>{
  const seconds=welcomeSecondsRemaining(welcomeDeadline,performance.now());
  count.textContent=seconds+'秒';button.disabled=seconds>0;count.hidden=seconds===0;
  if(seconds===0){clearInterval(welcomeTimer);status.textContent='遊ぶボタンを押せます。';}
 };
 update();welcomeTimer=setInterval(update,100);
}
async function init(){
 showWelcome();
 try {
  const response=await fetch('./catalog.json');
  if(!response.ok)throw Error('catalog');
  catalog=await response.json();
  ({ids,pools}=prepare(catalog));
  packPools=preparePackPools(catalog,pools);
  // A shared-results page is strictly read-only with respect to acquisition records.
  sharedShelf=sharedShelfIds(location.href,ids);
  shared=sharedShelf===null?sharedIds(location.href,ids):[];
  if(shared===null)load();
  const updated=document.getElementById('headerUpdateDate');
  updated.textContent=formattedDate(catalog.updated);
  if(catalog.updated)updated.dateTime=catalog.updated;
  render();catalogReady=true;
  if(welcomeAccepted&&shared===null&&packCredits(packProgress))openUnlock();
 }catch(e){
  console.error(e);app.innerHTML='<div class="error-box"><h2>動画データを読み込めませんでした</h2><p>ページを再読み込みしてください。</p><button class="primary" id="retry">再読み込み</button></div>';
  document.getElementById('retry').onclick=()=>location.reload();
 }
}
init();
