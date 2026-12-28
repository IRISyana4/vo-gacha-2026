export const RARITIES=['N','R','SR','SSR','UR'];
export const RATES=Object.freeze({N:50,R:30,SR:16,SSR:3.5,UR:.5});
export const STORAGE_KEY='vo-gacha-2026:collection:v1';
export function viewLabel(views,member=false){
 if(member)return 'メンバー限定';
 return (Math.round(views/1000)/10).toFixed(1)+'万回';
}
export function highestRarity(videos){
 return RARITIES[Math.max(...videos.map(v=>RARITIES.indexOf(v.r)))];
}
export function rarity(v,member=false){
 if(member) return 'N';
 if(!Number.isFinite(v)||v<0)throw new Error('invalid views');
 return v>=1000000?'UR':v>=300000?'SSR':v>=100000?'SR':v>=30000?'R':'N';
}
export function prepare(catalog){
 const ids=new Map(),pools=Object.fromEntries(RARITIES.map(x=>[x,[]]));
 if(!Array.isArray(catalog.channels)||!Array.isArray(catalog.videos))throw new Error('invalid catalog');
 for(const [index,v] of catalog.videos.entries()){
  if(!/^[A-Za-z0-9_-]{11}$/.test(v.id)||ids.has(v.id)||!catalog.channels[v.c])throw new Error('invalid video');
  v.r=rarity(v.v,v.m);v.index=index;
  ids.set(v.id,v);pools[v.r].push(v);
 }
 for(const r of RARITIES)if(pools[r].length===0)throw new Error('empty rarity pool: '+r);
 return {ids,pools};
}
export function chooseRarity(rng=Math.random){
 let x=rng()*100;
 for(const r of RARITIES){ if(x<RATES[r])return r;x-=RATES[r];}
 return 'UR';
}
export function draw(pools,n,rng=Math.random){
 if(n!==1&&n!==10)throw new Error('invalid draw count');
 for(const r of RARITIES)if(!pools[r].length)throw new Error('empty rarity pool: '+r);
 return Array.from({length:n},()=>{const r=chooseRarity(rng),p=pools[r];return p[Math.floor(rng()*p.length)];});
}
export function sanitizeHoldings(raw,ids){
 const out=Object.create(null);
 if(raw&&typeof raw==='object')for(const [id,count] of Object.entries(raw)){
  if(ids.has(id)&&Number.isSafeInteger(count)&&count>0)out[id]=count;
 }
 return out;
}
export function addResults(holdings,results){
 return results.map(v=>{
  const newVideo=!(holdings[v.id]>0);
  holdings[v.id]=Math.min(Number.MAX_SAFE_INTEGER,(holdings[v.id]||0)+1);
  return {v,newVideo,count:holdings[v.id]};
 });
}
export function filterCollection(videos,format='all',rarity='all'){
 return videos.filter(v=>(format==='all'||v.f===format)&&(rarity==='all'||v.r===rarity));
}
export function sortVideos(videos,sort){
 const byView=(a,b)=>b.v-a.v||a.id.localeCompare(b.id);
 const byDate=(a,b,asc=false)=>{
  if(!a.d&&!b.d)return byView(a,b);
  if(!a.d)return 1;if(!b.d)return -1;
  return (asc?a.d.localeCompare(b.d):b.d.localeCompare(a.d))||byView(a,b);
 };
 const idx=x=>RARITIES.indexOf(x.r);
 return [...videos].sort((a,b)=>{
  if(sort==='dateDesc')return byDate(a,b);
  if(sort==='dateAsc')return byDate(a,b,true);
  if(sort==='rarityAsc')return idx(a)-idx(b)||byView(a,b);
  return idx(b)-idx(a)||byView(a,b);
 });
}
export function sharedIds(url,ids){
 const raw=new URL(url).searchParams.get('r');
 if(raw===null)return null;
 const parts=raw.split(',');
 if(![1,10].includes(parts.length)||parts.some(x=>!ids.has(x)))return [];
 return parts;
}
export function shareUrl(url,results){
 const base=new URL(url);base.search='';base.hash='';
 base.searchParams.set('r',results.map(x=>typeof x==='string'?x:x.id).join(','));base.searchParams.set('v','2');
 return base.toString();
}

// A pack restricts the pool, never the original rarity thresholds or rates.
export const PACK_GROUPS=Object.freeze({ireisu:'いれいす',starpola:'すたぽら',chronova:'クロノヴァ',blackflap:'ブラフラ'});
export const PACK_PROGRESS_KEY='vo-gacha-2026:pack-progress:v1';
export const PACK_INTERVAL=100;
export const GROUP_PACK_IDS=Object.freeze(Object.keys(PACK_GROUPS));
export function preparePackPools(catalog,pools){
 return {all:pools,...Object.fromEntries(GROUP_PACK_IDS.map(id=>[id,Object.fromEntries(RARITIES.map(r=>[r,pools[r].filter(v=>catalog.channels[v.c].group===PACK_GROUPS[id])]))]))};
}
export function packAvailable(pool){return !!pool&&RARITIES.every(r=>Array.isArray(pool[r])&&pool[r].length>0);}
export function packSize(pool){return RARITIES.reduce((sum,r)=>sum+(pool?.[r]?.length||0),0);}
export function sanitizePackProgress(raw,legacyHoldings){
 const legacyTotal=Object.entries(legacyHoldings&&typeof legacyHoldings==='object'?legacyHoldings:{}).reduce((sum,[id,n])=>/^[A-Za-z0-9_-]{11}$/.test(id)&&Number.isSafeInteger(n)&&n>0?Math.min(Number.MAX_SAFE_INTEGER,sum+n):sum,0);
 const unlocked=[...new Set(Array.isArray(raw?.unlocked)?raw.unlocked.filter(id=>GROUP_PACK_IDS.includes(id)):[])];
 const total=Math.max(legacyTotal,Number.isSafeInteger(raw?.total)&&raw.total>=0?raw.total:0,unlocked.length*PACK_INTERVAL);
 return {total,unlocked};
}
export function packCredits(progress){return Math.max(0,Math.min(GROUP_PACK_IDS.length,Math.floor(progress.total/PACK_INTERVAL))-progress.unlocked.length);}
export function nextPackMilestone(progress){return progress.unlocked.length>=GROUP_PACK_IDS.length||Math.floor(progress.total/PACK_INTERVAL)>=GROUP_PACK_IDS.length?null:(Math.floor(progress.total/PACK_INTERVAL)+1)*PACK_INTERVAL;}
export function recordDraws(progress,n){if(n!==1&&n!==10)throw new Error('invalid draw count');progress.total=Math.min(Number.MAX_SAFE_INTEGER,progress.total+n);return progress;}
export function unlockPack(progress,id,packs){
 if(!GROUP_PACK_IDS.includes(id)||progress.unlocked.includes(id)||packCredits(progress)<1||!packAvailable(packs[id]))return false;
 progress.unlocked.push(id);return true;
}
export function revealDuration(videos,reduce=false){return !reduce&&highestRarity(videos)==='UR'?680:0;}

// First-visit notice acknowledgement is independent of all gameplay records.
export const WELCOME_KEY='vo-gacha-2026:welcome:v1';
export const WELCOME_WAIT_MS=10000;
export function welcomeSecondsRemaining(deadline,now){return Math.max(0,Math.ceil((deadline-now)/1000));}
export function welcomeWasAccepted(storage){try{return storage.getItem(WELCOME_KEY)==='1';}catch{return false;}}
export function saveWelcomeAcceptance(storage){try{storage.setItem(WELCOME_KEY,'1');return true;}catch{return false;}}

// Display shelf is separate from acquisition and pack progress.
export const SHELF_KEY='vo-gacha-2026:shelf:v1';
export const SHELF_SIZE=6;
export function sanitizeShelf(raw,holdings,ids){
 const seen=new Set();
 return Array.from({length:SHELF_SIZE},(_,i)=>{
  const id=Array.isArray(raw)?raw[i]:null;
  if(typeof id!=='string'||!ids.has(id)||!(holdings[id]>0)||seen.has(id))return null;
  seen.add(id);return id;
 });
}
export function placeShelf(shelf,slot,id,holdings,ids){
 if(!Number.isInteger(slot)||slot<0||slot>=SHELF_SIZE)return null;
 if(id!==null&&(!ids.has(id)||!(holdings[id]>0)))return null;
 const next=sanitizeShelf(shelf,holdings,ids);
 const previous=next[slot];
 if(id!==null&&previous!==id){
  const other=next.indexOf(id);
  if(other>=0)next[other]=previous;
 }
 next[slot]=id;return next;
}

// Shared memorials carry only the six slot IDs, in order. Never import them into holdings.
export function shelfShareUrl(url,shelf){
 const base=new URL(url);base.search='';base.hash='';
 base.searchParams.set('m',Array.from({length:SHELF_SIZE},(_,i)=>shelf[i]||'').join(','));base.searchParams.set('v','2');
 return base.toString();
}
export function sharedShelfIds(url,ids){
 const raw=new URL(url).searchParams.get('m');
 if(raw===null)return null;
 const parts=raw.split(',');
 if(parts.length!==SHELF_SIZE||parts.some(id=>id!==''&&!/^[A-Za-z0-9_-]{11}$/.test(id)))return [];
 const seen=new Set();
 return parts.map(id=>{
  if(!id||!ids.has(id)||seen.has(id))return null;
  seen.add(id);return id;
 });
}
