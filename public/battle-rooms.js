/* 2–8 player room lobby. The server owns seats, readiness, clocks and scores. */
(function(){
'use strict';
let root,room=null,lobby=null,owner='',busy=false,polling=false,lastPoll=0,offset=0,epoch=0,signature='',modal=null,catalog=[],filter='all',chatOpen=false,chatMuted=false,soundMuted=true,chatBusy=false,lastMessage=0,readMessage=0,introId='',noticeTimer,replay=false;
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const who=()=>typeof currentStudent!=='undefined'&&currentStudent?String(currentStudent.studentId||''):'';
const visible=()=>root&&!root.classList.contains('hidden');
const live=()=>room&&['waiting','playing'].includes(room.status)&&room.members.some(m=>m.id===room.me&&!m.left);
const modes={mixed:'영한·한영 혼합',engToKor:'영어 → 한글',korToEng:'한글 → 영어'};
let connectionLost=false;
const bubbleEvents=new Map();
const clockSamples=[],responseClocks=new WeakMap(),pendingSync=new Set();
function clockSample(serverNow,sent,received){const rtt=Math.max(0,received-sent),sample={rtt,offset:new Date(serverNow).getTime()-(sent+received)/2};if(!Number.isFinite(sample.offset)||rtt>10000)return null;clockSamples.push(sample);if(clockSamples.length>8)clockSamples.shift();return clockSamples.reduce((a,b)=>a.rtt<=b.rtt?a:b).offset;}
function syncPayload(payload){return {...payload,protocol:2,...(room&&room.id===payload.id&&room.preparedQuestion&&!document.hidden?{readyRound:room.round,syncToken:room.syncToken}: {})};}
async function acknowledgePrepared(){const id=room?.id,token=room?.syncToken,version=epoch;if(!token||room.status!=='playing'||room.roundAt||room.members.some(m=>m.id===room.me&&m.loaded)||!room.preparedQuestion||document.hidden||!visible()||pendingSync.has(token))return;pendingSync.add(token);try{const data=await api('Poll',{id});if(version===epoch&&room?.id===id)accept(data);}catch(_){/* Normal polling retries a lost acknowledgement. */}finally{pendingSync.delete(token);}}
function preparationLabel(){
 if(castleMode()&&room.preparing&&!room.soloMode&&!room.canChooseSolo){
  const left=Math.ceil((Date.parse(room.prepareDeadline)-Date.now()-offset)/1000);
  return left>0?'문제 로딩 대기 · 최대 '+left+'초 남음':'참가자 준비 확인 중';
 }
 return room.soloWaitUntil?'친구의 재접속을 기다려요':room.preparing?'다음 문제를 준비하고 있어요':room.round===0?'곧 시작해요':'다음 문제';}

const podiumFootGaps={"event-christmas.png":3.6,"title-dictionary-b.png":0,"achievement-battle-chick.png":12,"achievement-madness-max.png":8.398,"achievement-wrong-hunter.png":2.148,"title-dictionary.png":11.133,"title-predator.png":3.125,"title-slayer.png":7.617,"title-collector.png":7.031,"achievement-vocab-trainer.png":6.055,"achievement-king.png":4.297,"title-madman.png":11.133,"achievement-reborn.png":3.711,"title-chick.png":9.375,"title-holic.png":3.711,"achievement-conqueror.png":1.172,"achievement-success.png":8.008,"achievement-teacher-blessing.png":1.758};
const emojis=['👏','😄','😭','🔥','😛'];
const reactionStyles=['clap','smile','cry','fire','tongue'];
const reactionLabels=['박수','함박웃음','울음','불타는 의지','메롱'];
const sticker=name=>'<span class="br-sticker br-sticker-'+name+'" aria-hidden="true"></span>';
const reactionArt=emoji=>{const i=emojis.indexOf(emoji);return i>=0?sticker(reactionStyles[i]):esc(emoji);};
let reactionsOpen=false,lastReactionAt=0,animationFrame=0;
const roundFeedback=new Map();
let timerKey='',timerFraction=1,phaseRefreshKey='';
const cienSymbols={"solo": "<svg class=\"ci-glyph\" aria-hidden=\"true\" viewBox=\"0 0 32 32\" width=\"24\" height=\"24\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 10Q8 5 14 7Q18 2 18 9C31 10 33 29 16 29S1 13 12 10Z\" fill=\"#ffcf47\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><circle cx=\"12\" cy=\"18\" r=\"1.35\" fill=\"#3a306b\" stroke=\"none\" stroke-width=\"1.8\"/><circle cx=\"20\" cy=\"18\" r=\"1.35\" fill=\"#3a306b\" stroke=\"none\" stroke-width=\"1.8\"/><path d=\"M14 20q2 -2 4 0l-2 2Z\" fill=\"#ff9251\" stroke=\"none\" stroke-width=\"1.9\"/><circle cx=\"10\" cy=\"20\" r=\"1.25\" fill=\"#ff899c\" stroke=\"none\" stroke-width=\"1.8\"/><circle cx=\"22\" cy=\"20\" r=\"1.25\" fill=\"#ff899c\" stroke=\"none\" stroke-width=\"1.8\"/><path d=\"M6 12Q16 6 26 12L25 8Q16 3 7 8Z\" fill=\"#ff899c\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><path d=\"M24 9l6 -4 -1 7Z\" fill=\"#ff899c\" stroke=\"#3a306b\" stroke-width=\"1.9\"/></svg>", "castle": "<svg class=\"ci-glyph\" aria-hidden=\"true\" viewBox=\"0 0 32 32\" width=\"24\" height=\"24\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 28V6H7V10H11V6H14V14H18V6H21V10H25V6H29V28Z\" fill=\"#78bcff\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><path d=\"M9 28V16H23V28Z\" fill=\"#e4deff\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><path d=\"M13 28V24A3 3 0 0 1 19 24V28Z\" fill=\"#9983fc\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><g transform=\"translate(16 13) scale(0.6)\"><path d=\"M0 -10 3 -4 10 -3 5 2 6 9 0 6 -6 9 -5 2 -10 -3 -3 -4Z\" fill=\"#ffcf47\" stroke=\"#3a306b\" stroke-width=\"2.1\"/></g></svg>", "dragon": "<svg class=\"ci-glyph\" aria-hidden=\"true\" viewBox=\"0 0 32 32\" width=\"24\" height=\"24\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 13 4 3 14 9Q16 7 19 9L28 3 25 14Q30 26 18 27H12Q3 24 8 13Z\" fill=\"#ff899c\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><path d=\"M9 15l4 2m10 -2 -4 2\" fill=\"none\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><rect x=\"7\" y=\"19\" width=\"18\" height=\"10\" rx=\"5\" fill=\"#ffcf47\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><circle cx=\"12\" cy=\"23\" r=\"1.5\" fill=\"#3a306b\" stroke=\"none\" stroke-width=\"1.8\"/><circle cx=\"20\" cy=\"23\" r=\"1.5\" fill=\"#3a306b\" stroke=\"none\" stroke-width=\"1.8\"/></svg>", "zombie": "<svg class=\"ci-glyph\" aria-hidden=\"true\" viewBox=\"0 0 32 32\" width=\"24\" height=\"24\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4\" y=\"6\" width=\"24\" height=\"22\" rx=\"7\" fill=\"#70e0c5\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><path d=\"M5 12Q4 3 12 4H21Q28 4 28 12L21 9 17 12 13 8 10 12Z\" fill=\"#9983fc\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><circle cx=\"11\" cy=\"17\" r=\"3\" fill=\"#ffffff\" stroke=\"#3a306b\" stroke-width=\"1.8\"/><circle cx=\"11\" cy=\"17\" r=\"1.3\" fill=\"#3a306b\" stroke=\"none\" stroke-width=\"1.8\"/><path d=\"M19 15l4 4m0 -4 -4 4M11 23h10m-6 -1v3m4 -3v3\" fill=\"none\" stroke=\"#3a306b\" stroke-width=\"1.9\"/></svg>", "create": "<svg class=\"ci-glyph\" aria-hidden=\"true\" viewBox=\"0 0 32 32\" width=\"24\" height=\"24\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4\" y=\"4\" width=\"24\" height=\"24\" rx=\"8\" fill=\"#ffcf47\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><path d=\"M16 10v12M10 16h12\" fill=\"none\" stroke=\"#3a306b\" stroke-width=\"3\"/></svg>", "edit": "<svg class=\"ci-glyph\" aria-hidden=\"true\" viewBox=\"0 0 32 32\" width=\"24\" height=\"24\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 9H28M4 23H28\" fill=\"none\" stroke=\"#3a306b\" stroke-width=\"3\"/><circle cx=\"11\" cy=\"9\" r=\"5\" fill=\"#ffcf47\" stroke=\"#3a306b\" stroke-width=\"1.8\"/><circle cx=\"21\" cy=\"23\" r=\"5\" fill=\"#9983fc\" stroke=\"#3a306b\" stroke-width=\"1.8\"/></svg>", "audioSettings": "<svg class=\"ci-glyph\" aria-hidden=\"true\" viewBox=\"0 0 32 32\" width=\"24\" height=\"24\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M3 11H9L17 5V27L9 21H3Z\" fill=\"#ffcf47\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><path d=\"M22 11Q27 16 22 21M26 7Q34 16 26 25\" fill=\"none\" stroke=\"#3a306b\" stroke-width=\"2.5\"/></svg>", "leave": "<svg class=\"ci-glyph\" aria-hidden=\"true\" viewBox=\"0 0 32 32\" width=\"24\" height=\"24\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4\" y=\"4\" width=\"15\" height=\"24\" rx=\"3\" fill=\"#e4deff\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><path d=\"M10 16H29M23 10L29 16 23 22\" fill=\"none\" stroke=\"#3a306b\" stroke-width=\"2.8\"/></svg>", "all": "<svg class=\"ci-glyph\" aria-hidden=\"true\" viewBox=\"0 0 32 32\" width=\"24\" height=\"24\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"4\" y=\"4\" width=\"10\" height=\"10\" rx=\"3\" fill=\"#9983fc\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><rect x=\"18\" y=\"4\" width=\"10\" height=\"10\" rx=\"5\" fill=\"#ffcf47\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><rect x=\"4\" y=\"18\" width=\"10\" height=\"10\" rx=\"5\" fill=\"#70e0c5\" stroke=\"#3a306b\" stroke-width=\"1.9\"/><rect x=\"18\" y=\"18\" width=\"10\" height=\"10\" rx=\"3\" fill=\"#e4deff\" stroke=\"#3a306b\" stroke-width=\"1.9\"/></svg>"};
const btn=(text,act,cls='',extra='')=>'<button type="button" '+(text?.startsWith?.('<svg class="ci-glyph"')?'data-hsm-icon-ready="1" ':'')+'class="br-btn '+cls+'" data-br="'+act+'" '+extra+'>'+text+'</button>';
const art=p=>'<img src="'+esc(/^\.\/images\/[\w/.-]+\.(?:png|webp)$/.test(p?.image||'')? (window.hsmEmblemUrl_||String)(p.image):'./images/emblems/title-chick.webp')+'" alt="'+esc(p?.name||'병아리')+'" draggable="false">';
const waves=s=>s.count?s.count+'웨이브':'∞ 무한'
const summary=s=>s.game==='zombie'?'좀비 · '+levels[s.level]+' · '+esc(s.title)+' · '+(s.count?'Day '+s.start+'–'+s.end:'DB 전체')+' · '+modes[s.mode]:(s.game==='dragon'?'레이드 · '+levels[s.level]+' · '+modes[s.mode]+' · ':s.game==='castle'?'캐슬 배틀 · ':'')+esc(String(s.title||'단어 대전').replace(/DB$/,''))+(s.game==='dragon'&&s.fullRange?' · 전 범위':'')+(s.kind==='school'?'':' · Day '+esc(s.start)+'–'+esc(s.end))+(s.game==='dragon'&&(s.endless||!s.count)?' · 토벌전':' · '+s.count+'문제');
function toast(t){let box=$('brToast');if(!box){box=document.createElement('div');box.id='brToast';box.className='br-toast';box.setAttribute('role','status');document.body.appendChild(box);}box.textContent=t;box.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>box.hidden=true,3500);}
let selectedGame='all';
const levels=['쉬움','보통','어려움','지옥'];
const isRaid=r=>['dragon','zombie'].includes(r?.settings?.game);
const themes={
 all:['단어 대전','개인전부터 협동까지','./images/battle-faceoff-cien-v3.webp'],
 solo:['병아리 대축제','개인전 · 가장 많은 정답에 도전해요','./images/battle/festival.webp'],
 castle:['캐슬 배틀','팀전 · 함께 상대의 성을 무너뜨려요','./images/battle/citadel-v1.webp'],
 dragon:['드래곤 레이드','1인 도전 · 2~8인 협동으로 화염룡 이그니를 쓰러뜨려요','./raid/world.webp'],
 zombie:['좀비 디펜스','1인 도전 · 2~4인 협동 · 단어를 맞혀 성벽을 지켜요','./zombie/gate.webp']
};
function gameBanner(){
 const [name,info,img]=themes[selectedGame];
 return '<div class="br-games">'+['모두','개인전','캐슬','레이드','좀비'].map((title,i)=>{
  const game=Object.keys(themes)[i];
  return btn(cienSymbols[game]+title,'game','br-game-pick','data-game="'+game+'" aria-pressed="'+(selectedGame===game)+'"')
 }).join('')+'</div><div class="br-hero br-hero-'+selectedGame+'" style="background-image:linear-gradient(90deg,#0b1738e6,#10193655 76%,#12183122),url('+img+')"><strong>'+name+'</strong><span>'+info+'</span></div>'
}
function raidCard(r){
 return {...r,status:r.stage==='room'?'waiting':'playing',members:Array(r.n),watchCount:r.watch,capacity:r.size,
 settings:r.settings||{game:'dragon',level:r.level,count:r.N,seconds:10,kind:'school',title:r.title}};
}
function raidRoom(s){
 if(s.stage!=='room')return {combat:s};
 const members=s.players.map((p,i)=>({...p,seat:i,id:p.visit||String(p.id),slot:p.id,online:p.online!==false}));
 return {id:s.id,me:members.find(x=>x.slot===s.me)?.id||'viewer',host:members[0].id,members,
 status:'waiting',settings:s.settings||raidCard(s).settings,capacity:s.size,title:s.title,locked:s.locked,
 serverNow:new Date(s.serverTime*1000).toISOString(),chat:s.chat||[],visits:Object.fromEntries(members.map(m=>[m.id,m.visit])),
 spectator:s.me<0,watchCount:s.watch.length,watchers:s.watchers};
}
async function api(action,payload={}){
 if(action==='Lobby'){
  const base=await baseApi('Lobby',{includeRaids:true,includeZombies:true}),raids=base.raids||[];delete base.raids;
  
  base.rooms=[...base.rooms,...raids.map(raidCard)].sort((a,b)=>Number(b.joined)-Number(a.joined));return base;
 }
 const current=room?.id===payload.id?room:null;
 const r=current||lobby?.rooms.find(x=>x.id===payload.id);
 if(action==='Dragon'||action==='Catalog'||(!['zombie','dragon'].includes(payload.game)&&!isRaid(r)))return baseApi(action,payload);
 const op=({WatchPoll:'poll',Unwatch:'leave',Join:r?.joined?'poll':'join'})[action]||action.toLowerCase();
 const p={...payload,op};
 if(action==='Start')p.expectedSettings=current.settings;
 if(action==='Kick'&&p.kind==='member')p.target=current.members.find(x=>x.id===p.target)?.slot;
 if(action==='Create'||action==='Edit')Object.assign(p,{size:p.capacity,N:p.count,limit:p.seconds,fromDay:p.start,toDay:p.end});
 try{
  const s=await baseApi('Dragon',p);
  return op==='leave'?s:raidRoom(s);
 }catch(e){
  if(op==='poll'&&/만료된 방|참여 중인 방이 아니|종료된 방/.test(e.message))return {kicked:true,expired:e.message};
  throw e;
 }
}
async function baseApi(action,payload={}){const account=who();if(!account)throw Error('로그인 후 이용해주세요.');const token=await window.hsmEnsureStudentSession_(false);if(account!==who())throw Error('계정이 변경됐어요.');payload=syncPayload(payload);const sent=Date.now(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),['Poll','WatchPoll'].includes(action)||action==='Dragon'&&payload.op==='poll'?6000:15000);try{const res=await fetch(window.HANSALMAE_CONFIG.apiUrl.replace(/\/api\/?$/,'/word-battle'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'room'+action,payload}),signal:controller.signal});const data=await res.json();if(account!==who())throw Error('계정이 변경됐어요.');if(!res.ok||!data.success)throw Error(data.message||'연결을 다시 확인해주세요.');if(data.result?.serverNow){const estimate=clockSample(data.result.serverNow,sent,Date.now());if(estimate!==null)responseClocks.set(data.result,estimate);}return data.result;}finally{clearTimeout(timer);}}
function reset(){budgetKey='';budgetText='';closeRaid();rewardObserver?.disconnect();rewardObserver=null;resetEntrances();window.HSMBattleAudio?.stop();connectionLost=false;clockSamples.length=0;pendingSync.clear();endChatKeyboard();room=null;lobby=null;epoch++;signature='';lastPoll=0;lastMessage=0;readMessage=0;introId='';chatOpen=false;closeModal();root?.classList.add('hidden');}
function exitToLobby(message){
 closeModal();endChatKeyboard();resetEntrances();window.HSMBattleAudio?.stop();
 room=null;lobby=null;epoch++;signature='';lastPoll=0;render();toast(message);
}
const gameFrames={dragon:'./raid/index.html?v=337',zombie:'./zombie/index.html?v=324'};
const battleImages=new Map(),prefetched=new Set();
const battleAssets={
 dragon:['raid/d.webp','raid/turn.webp','raid/world.webp','raid/arm.webp','raid/heads.webp'],
 zombie:['zombie/z.webp','raid/world.webp'],
 castle:['images/battle/citadel-v1.webp','images/battle/torch.webp','images/battle/wood-deck-v1.svg','images/battle/wood-scoreboard-v1.svg'],
 solo:['images/battle/festival.webp','images/battle/farm-arena-v1.svg']
};
function prepareBattle(kind,early=false){
 if(!Array.isArray(battleAssets[kind])||document.hidden||typeof Image==='undefined')return;
 if(gameFrames[kind]&&!prefetched.has(kind)){
  prefetched.add(kind);
  const page=document.createElement('link');
  page.rel='prefetch';page.href=gameFrames[kind];page.fetchPriority='low';document.head.appendChild(page);
 }
 for(const path of battleAssets[kind]){
  let img=battleImages.get(path);
  if(!img||img.complete&&!img.naturalWidth){
   img=new Image();img.fetchPriority=early?'low':'high';img.decoding='async';img.src='./'+path;
   battleImages.set(path,img);
  }else if(!early)img.fetchPriority='high';
 }
}
function prepareLobby(){
 const net=window.navigator?.connection;
 if(net?.saveData||/2g/.test(net?.effectiveType||''))return;
 for(const kind of ['zombie','dragon','castle','solo'])prepareBattle(kind,true);
}
function accept(data){if(data.combat){
 if(raidDialog)return;
 closeModal();endChatKeyboard();resetEntrances();window.HSMBattleAudio?.stop();room=null;lobby=null;epoch++;signature='';render();openRaid(data.combat);return;
}if(room?.id===data.id&&new Date(data.serverNow)<new Date(room.serverNow))return;
 if(!data.spectator&&data.members?.some(m=>m.id===data.me&&m.left&&m.unansweredRun===3)){
  exitToLobby('3문제 연속으로 답을 제출하지 않아 자동 퇴장했어요.');return;
 }
 connectionLost=false;const previous=room,changed=room?.id!==data.id;offset=responseClocks.get(data)??(new Date(data.serverNow).getTime()-Date.now());if(data.syncEnabled&&!data.revealUntil){data.question=data.roundAt&&Date.now()+offset>=new Date(data.roundAt).getTime()?data.preparedQuestion:null;}room=data;if(data.status==='waiting'&&(changed||previous?.status!=='waiting'||previous?.settings?.game!==data.settings?.game))prepareBattle(data.settings?.game);if(room.spectator){resetEntrances();render();return;}trackFestival(previous,changed);
if(previous?.status!==room.status&&['playing','finished'].includes(room.status))window.scrollTo?.(0,0);
 if(!changed && castleMode() && previous.status==='waiting' && data.status==='waiting' &&
    data.members.some(m=>previous.members.some(old=>old.id===m.id&&old.side!==m.side)))toast('팀 편성이 바뀌었어요. 내 팀을 확인해주세요.');
 if(!changed && previous.status==='waiting' && data.status==='waiting' &&
    JSON.stringify(previous.settings)!==JSON.stringify(data.settings)) {
   toast('출제 조건이 바뀌었어요. 확인 후 다시 준비해주세요.');
 }
 if(data.status==='finished'&&previous?.status!=='finished')chatOpen=false;
 if(changed)roundFeedback.clear();
 if(previous?.id===data.id&&previous.status==='playing'&&data.status==='playing'){
  if(previous.round!==data.round)roundFeedback.clear();
  for(const p of data.members){const before=previous.members.find(m=>m.id===p.id);
   if(before&&p.score>before.score)roundFeedback.set(p.id,{key:data.id+':'+data.round+':'+p.score,text:'+'+(p.score-before.score),correct:true});
   else if(!data.soloMode&&data.revealUntil&&!previous.revealUntil&&previous.round===data.round&&before&&!p.left&&p.online!==false)roundFeedback.set(p.id,{key:data.id+':'+data.round+':miss',text:'오답',correct:false});
  }
 }
if(changed){chatOpen=data.status!=='waiting'&&data.status!=='finished';reactionsOpen=false;lastMessage=0;readMessage=0;signature='';bubbleEvents.clear();}render();if(data.syncToken&&data.preparedQuestion)setTimeout(acknowledgePrepared,0);if(data.status==='finished'&&data.reward&&!accept.paid?.has(data.id)){(accept.paid||=new Set()).add(data.id);window.refreshExperienceUi_?.();window.HSMEmblems?.load(true);try{localStorage.removeItem('hsmMonthlyRankingCacheV2');}catch(_){}}}
function pollInterval(){
 if(!room)return 5000;
 if(room.spectator)return room.status==='finished'?Infinity:room.status==='waiting'?2000:750;
 if(room.status==='playing')return room.soloWaitUntil?1200:room.preparing||!room.question?300:1200;
 if(room.status==='waiting')return room.members?.some(m=>m.id===room.me&&m.ready&&m.id!==room.host)?1000:2000;
 if(room.status==='finished')return room.reward&&room.nextRoom?Infinity:room.reward?5000:2000;
 return Infinity;
}
async function refresh(force=false){if(raidDialog)return;if(!visible()||!who()||document.hidden||busy||polling)return;const interval=pollInterval();if(!force&&Date.now()-lastPoll<interval)return;lastPoll=Date.now();polling=true;const version=epoch,id=room?.id;try{if(room?.spectator&&room.status==='finished')return;const data=await api(room?.spectator?'WatchPoll':id?'Poll':'Lobby',id?{id}:{});if(version!==epoch||id!==room?.id)return;connectionLost=false;if(data.kicked){exitToLobby(data.expired||'방장에 의해 퇴장되었습니다.');return;}if(room?.spectator&&data.error){room=null;lobby=null;epoch++;signature='';lastPoll=0;toast(data.error);render();return;}if(id)accept(data);else{lobby=data;render();}updateRecovery();const status=$('brConnection');if(status){status.textContent=room?.spectator?(room.status==='finished'?'대전이 끝났어요.':'관전 중에는 답안 제출과 채팅이 제한돼요.'):'실시간 연결';status.classList.remove('is-reconnecting');}}catch(e){if(version===epoch){connectionLost=true;updateRecovery();const status=$('brConnection');if(status){status.textContent='연결 재시도 중';status.classList.add('is-reconnecting');}if(force)toast(e.message);}}finally{polling=false;}}
async function open(game){if(!who())return;if(Object.hasOwn(themes,game)){selectedGame=game;filter='all';prepareBattle(game)}prepareLobby();owner=who();window.hsmRememberCurrentScreen_?.();window.hsmUnmountSchoolStudy_?.();window.hideAllStudentMainScreens_();root.classList.remove('hidden');window.setActiveMenu?.('mypage');window.scrollTo(0,0);signature='';render();await refresh(true);}
function header(){if(!room||['finished','closed'].includes(room.status))return '';const waiting=room.status==='waiting';return '<header data-kind="'+esc(room.settings.game||'solo')+'" class="br-header '+(waiting?'br-wait-header':'')+'"><div>'+(waiting?'<span class="br-room-eyebrow">대전 대기실</span>':'')+'<h1>'+esc(room.title)+'</h1>'+(waiting?'<div class="br-room-meta"><p>'+summary(room.settings).replace(/ · (?:[0-9]+문제|토벌전)$/,'')+'</p><div class="br-room-badges"><span>'+(room.settings.game==='zombie'?waves(room.settings)+'</span><span>시간 무제한':(room.settings.game==='dragon'&&(room.settings.endless||!room.settings.count)?'토벌전':esc(room.settings.count)+'문제')+'</span><span>'+esc(room.settings.seconds)+'초')+'</span></div></div>':'<p>'+summary(room.settings)+' · '+esc(room.settings.seconds)+'초</p>')+'</div>'+(room.status==='finished'?'':'<div class="br-header-actions">'+(room.status==='playing'&&canManage()&&castleMode()?watchButton():'')+(waiting&&!room.spectator&&room.host===room.me?btn((waiting?cienSymbols.edit:'')+'방 설정','edit','br-quiet'):'')+btn((waiting?cienSymbols.audioSettings:'')+'소리','audioSettings','br-quiet')+btn((waiting?cienSymbols.leave:'')+'나가기','leave','br-quiet')+'</div>')+'</header>';}
function roomCard(r){const full=r.members.length>=r.capacity,playing=r.status==='playing',unavailable=!r.joined&&(full||playing),settings=r.settings;return '<button type="button" data-kind="'+esc(settings.game||'solo')+'" class="br-room-tile'+(playing?' is-playing':'')+'" data-br="join" data-id="'+esc(r.id)+'" '+(unavailable?'disabled':'')+' aria-label="'+esc(r.title)+' · '+(r.joined?'이어 들어가기':playing?'대전 중':full?'만석':'입장하기')+'"><span class="br-tile-top"><span class="br-tile-status">'+(r.joined?'참여 중':playing?'대전 중':full?'만석':'대기 중')+'</span><span class="br-tile-count">'+r.members.length+'<span>/'+r.capacity+'명</span></span></span><strong class="br-tile-title">'+(settings.game==='zombie'?'좀비 · '+levels[settings.level]+' · ':isRaid(r)?'레이드 · '+levels[settings.level]+' · ':settings.game==='castle'?'🏰 캐슬 배틀 · ':'')+esc(r.title)+'</strong><span class="br-tile-source">'+esc(String(settings.title||'단어 대전').replace(/DB$/,''))+'<span class="br-tile-range">'+(settings.kind==='school'?'':settings.fullRange||settings.game==='zombie'&&!settings.count?' · 전 범위':' · D'+esc(settings.start)+(settings.start===settings.end?'':'–'+esc(settings.end)))+'</span></span><span class="br-tile-settings">'+(settings.game==='zombie'?waves(settings)+' · '+(settings.count?'시간 무제한':'DB 전체'):(settings.game==='dragon'&&(settings.endless||!settings.count)?'토벌전':esc(settings.count)+'문제')+' · '+esc(settings.seconds)+'초')+'</span><span class="br-tile-bottom"><span class="br-tile-host">'+art(r.host)+'<span>'+esc(r.host?.name||'친구')+'</span></span>'+(r.locked?'<svg class="br-tile-lock" viewBox="0 0 20 20" role="img" aria-label="비밀방"><rect x="4" y="8" width="12" height="9" rx="2"/><path d="M7 8V5a3 3 0 0 1 6 0v3"/></svg>':'<span class="br-tile-arrow" aria-hidden="true">'+(unavailable?'':'↗')+'</span>')+'</span></button>';}

const teamModes={host:'방장 지정',free:'자유 팀 선택',random:'랜덤 배정'};
function teamControls(){
 const mode=room.settings.teamMode||'host',host=room.host===room.me;
 const side=room.members.find(m=>m.id===room.me)?.side;
 const actions=mode==='free'?['blue','red'].map(s=>btn(teamLabel(s)+(s===side?' ✓':''),'side','cb-pick cb-pick-'+s,'data-side="'+s+'" aria-pressed="'+(s===side)+'" '+(s===side?'disabled':''))).join(''):
 host?(mode==='random'?btn('다시 섞기','reshuffle','br-quiet'):btn('팀 편성','teams','br-quiet')):'';
 return '<div class="cb-mode"><div><b>'+esc(teamModes[mode])+'</b>'+(canManage()?watchButton():'<small>관전 '+Number(room.watchCount||0)+'/3</small>')+'</div><div>'+actions+'</div></div>';
}
function listedRoom(r){
 const card=roomCard(r);
 if((r.settings.game!=='castle'&&!isRaid(r))||r.joined)return card;
 const full=r.watchCount>=3&&!r.watching;
 return '<div class="cb-listing">'+card+btn((r.watching?'관전 이어보기':full?'관전 만석':'관전하기')+' · '+Number(r.watchCount||0)+'/3','watch','cb-watch','data-id="'+esc(r.id)+'" '+(full?'disabled':''))+'</div>';
}
async function watch(id,password=''){
 const data=await api('Watch',{id,password});
 closeModal();epoch++;signature='';accept(data);window.scrollTo(0,0);
}
function renderSpectator(){
 const sig=JSON.stringify({...room,serverNow:null});
 if(signature===sig)return;
 signature=sig;
 const waiting=room.status==='waiting',finished=room.status==='finished',state=room.castle||{};
 const winner=state.blue===state.red?state.tiebreakWinner:state.blue>state.red?'blue':'red';
 const label=finished?(state.forfeit||state.blue==null||state.red==null?'대전 중단':winner?teamLabel(winner)+' 팀 승리!':'무승부'):waiting?'시작을 기다리고 있어요':'문제 '+(room.round+1)+' / '+room.settings.count;
 const q=room.question;
 const content=q?'<div class="cb-prompt"><h3>'+esc(q.prompt)+'</h3><ol>'+q.options.map(o=>'<li class="'+(o.correct?'correct':'')+'">'+(o.correct?'✓ ':'')+esc(o.text)+'</li>').join('')+'</ol></div>':(!waiting&&!finished?'<p>다음 문제를 준비하고 있어요.</p>':'');
 root.innerHTML='<section class="cb-spectator"><header><div><small>캐슬 배틀 · '+(finished?'관전 종료':'관전 중 '+room.watchCount+'/3')+'</small><h2>'+esc(room.title)+'</h2></div>'+btn('나가기','leave','br-quiet')+'</header><h3>'+esc(label)+'</h3><div class="cb-live">'+castleBoard(false)+'</div>'+content+'<p id="brConnection">'+(finished?'대전이 끝났어요.':'관전 중에는 답안 제출과 채팅이 제한돼요.')+'</p></section>';
 drawSiege();
}
let raidDialog=null;
window.hsmZombieBoard_=payload=>baseApi('ZombieBoard',payload);
function closeRaid(){
 if(!raidDialog)return;
 window.HSMBattleAudio?.stop();raidDialog.close();raidDialog.remove();raidDialog=null;
 delete window.hsmRaidReactions;delete window.hsmRaidStart;delete window.hsmRaidImage;delete window.hsmRaidRequest;delete window.hsmRaidClose;
 lastPoll=0;
}
function installRaidReactions(dialog,frame,zombie,combat){
 const layer=document.createElement('div'),dock=document.createElement('div')
 layer.className='br-root raid-emotes'
 dock.className='battle-picker'
 layer.append(dock);dialog.append(layer)
 const seen=new Map(),active=new Map()
 let open=false,last=-Infinity,latest=-Infinity
 function draw(){dock.innerHTML=reactionPicker(open)}
 draw()
 function position(){
  const canvas=frame.contentDocument?.querySelector('canvas')
  if(!canvas)return
  const rect=canvas.getBoundingClientRect(),pad=parseFloat(getComputedStyle(frame).paddingTop)||0
  Object.assign(layer.style,{left:rect.left+'px',top:pad+rect.top+'px',width:rect.width+'px',height:rect.height+'px'})
  dock.style.left=zombie?'10.25%':'26%'
  dock.style.setProperty('--picker-x',Math.max(5,Math.min(rect.width-233,rect.width*(zombie ? .1025 : .26)-119))-rect.width*(zombie ? .1025 : .26)+'px')
 }
 const observer=new ResizeObserver(position)
 frame.addEventListener('load',()=>{
  const canvas=frame.contentDocument?.querySelector('canvas')
  if(canvas)observer.observe(canvas)
  position()
 })
 observer.observe(frame)
 dialog.addEventListener('close',()=>observer.disconnect(),{once:true})
 function bubble(id,body,ms,rest){
  const i=combat.players.findIndex(v=>v.id===id),n=combat.players.length
  if(i<0||!emojis.includes(body)||ms<100)return
  active.get(id)?.remove()
  const b=document.createElement('span')
  const x=zombie?(n===4?[57,152,248,343][i]:200+96*(i-(n-1)/2)):10+(i%4+.5)*380/Math.min(4,n-4*Math.floor(i/4))
  const y=zombie?(rest?533:265):n<=4?264:239+55*Math.floor(i/4)
  b.className='br-bubble is-showing'
  b.style.left=x/4+'%';b.style.top=y/8+'%'
  b.innerHTML=reactionArt(body)
  b.setAttribute('aria-label',combat.players[i].name+' · '+reactionLabels[emojis.indexOf(body)])
  layer.append(b);active.set(id,b)
  setTimeout(()=>{b.remove();if(active.get(id)===b)active.delete(id)},ms)
 }
 function sync(s){
  if(s.id!==combat.id||s.serverTime<latest)return
  latest=s.serverTime
  if(!layer.style.width||layer.style.width==='0px')position()
  layer.hidden=!!s.entry||s.stage!=='playing'
  dock.hidden=s.me<0||!!s.players.find(v=>v.id===s.me)?.out
  if(layer.hidden)return
  for(const [key,event] of Object.entries(s.reactions||{})){
   const id=+key
   if(id===s.me||seen.get(id)>=event.at)continue
   seen.set(id,event.at)
   bubble(id,event.body,Math.min(2200,3200-1000*(s.serverTime-event.at)),s.z?.phase==='rest')
  }
  combat=s
 }
 dock.onclick=async e=>{
  const button=e.target.closest('button')
  if(!button||dock.hidden||layer.hidden)return
  if(button.dataset.br==='reactionsToggle'){open=!open;draw();return}
  open=false;draw()
  const body=button.dataset.emoji
  if(!emojis.includes(body)||performance.now()-last<3000)return
  last=performance.now()
  bubble(combat.me,body,2200,combat.z?.phase==='rest')
  try{await window.hsmRaidRequest('reaction',{id:combat.id,body})}catch{last=-Infinity;active.get(combat.me)?.remove()}
 }
 frame.addEventListener('load',()=>frame.contentDocument?.addEventListener('pointerdown',()=>{if(open){open=false;draw()}},{passive:true}))
 window.hsmRaidReactions=sync
 sync(combat)
}
function openRaid(combat){
 if(raidDialog||room||!who())return;
 const student=who(),dialog=document.createElement('dialog'),frame=document.createElement('iframe');
 raidDialog=dialog;
 dialog.style.cssText='padding:0;border:none;border-radius:0;width:100vw;height:100dvh;max-width:none;max-height:none;background:#090f22;margin:0';
 frame.style.cssText='border:0;display:block;width:100%;height:100%;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom);box-sizing:border-box';
 const zombie=combat.settings?.game==='zombie';frame.title=zombie?'좀비 디펜스':'드래곤 레이드';
 window.HSMBattleAudio?.scene(zombie?'Lockdown':'Wyrm','');
 window.hsmRaidRequest=(op,payload)=>{
  if(student!==who()||raidDialog!==dialog)throw Error('로그인이 변경됐어요.');
  return op==='catalog'?api('Catalog'):api('Dragon',{...payload,op});
 };
 window.hsmRaidStart=combat;
 window.hsmRaidImage=path=>new URL((window.hsmEmblemUrl_||String)(path),document.baseURI).href;
 window.hsmRaidClose=(notice)=>{if(zombie&&!combat.N&&combat.me>=0)window.hsmZombiePlayed_?.();if(typeof notice==="string")toast(notice);window.refreshExperienceUi_?.();window.HSMEmblems?.load(true);try{localStorage.removeItem('hsmMonthlyRankingCacheV2')}catch{}closeRaid();signature='';render();refresh(true);};
 
 dialog.addEventListener('cancel',e=>{e.preventDefault();frame.contentWindow?.raidExit?.()});
 const src=zombie?gameFrames.zombie:gameFrames.dragon;
 const veil=document.createElement('div');
 veil.style.cssText='position:absolute;inset:0;z-index:20;display:grid;place-content:center;justify-items:center;gap:18px;background:#101730;color:white';
 const message=document.createElement('strong'),retry=document.createElement('button');
 message.textContent=frame.title+' 입장 중…';
 retry.type='button';retry.textContent='화면 다시 불러오기';retry.hidden=true;
 retry.style.cssText='padding:12px 18px;background:#344980;color:white;border-radius:12px;border:0';
 veil.append(message,retry);dialog.append(veil);
 let warnTimer;
 function loadFrame(){
  clearTimeout(warnTimer);retry.hidden=true;message.textContent=frame.title+' 입장 중…';
  warnTimer=setTimeout(()=>{if(veil.isConnected){message.textContent='연결이 느려요. 다시 불러올 수 있어요.';retry.hidden=false}},8000);
  frame.src=src;
 }
 retry.onclick=loadFrame;
 frame.addEventListener('battlepaint',()=>{clearTimeout(warnTimer);veil.remove()},{once:true});
 frame.allow='autoplay';loadFrame();
 dialog.append(frame);installRaidReactions(dialog,frame,zombie,combat);document.body.append(dialog);dialog.showModal();
}
let budgetKey='',budgetUntil=0,budgetText='';
function budgetLine(){
 return '<div class="br-budget" style="font-size:13px;line-height:1.6;text-align:center;color:#33496c;margin:5px 0 9px;font-weight:700" aria-live="polite">'+esc(budgetText||'게임 4종 합산 · 하루 400 XP / 30P')+'</div>';
}
function syncBudget(){
 if(room && room.status!=='waiting'){budgetKey='';budgetText='';return;}
 const key=[who(),epoch,room?.id||'lobby',Math.floor((Date.now()+32400000)/86400000)].join('/');
 if(!who()||(key===budgetKey&&Date.now()<budgetUntil))return;
 if(key!==budgetKey)budgetText='';
 budgetKey=key;budgetUntil=Date.now()+60000;
 const paint=t=>{if(key!==budgetKey)return;budgetText=t;const el=root?.querySelector('.br-budget');if(el)el.textContent=t;};
 setTimeout(()=>{if(key!==budgetKey||!visible()||raidDialog||document.hidden||(room&&room.status!=='waiting')){if(key===budgetKey)budgetUntil=0;return;}
 baseApi('RewardBudget').then(b=>paint('오늘 게임 4종 합산 잔여 · '+Number(b.xpRemaining)+' XP / '+Number(b.pointsRemaining)+'P')).catch(()=>{
  if(key===budgetKey){budgetUntil=Date.now()+15000;paint('게임 4종 합산 · 하루 400 XP / 30P');}
 });
 },200);
}
function lobbyHtml(){const rooms=(lobby?.rooms||[]).filter(r=>selectedGame==='all'||(r.settings.game||'solo')===selectedGame).filter(r=>filter==='all'||(filter==='open'?r.status==='waiting'&&r.members.length<r.capacity:r.status==='playing'));return '<div class="br-lobby-heading"><h2>대전방 <span>'+rooms.length+'</span></h2>'+btn(cienSymbols.create+'방 만들기','create','br-primary')+'</div>'+gameBanner()+budgetLine()+(lobby?.raidUnavailable?'<p>레이드 목록을 다시 불러오고 있어요.</p>':'')+'<div class="br-lobby-bar"><div class="br-filters" role="group" aria-label="방 목록 필터">'+[['all','전체'],['open','입장 가능'],['playing','진행 중']].map(([v,label])=>btn(label,'filter',filter===v?'is-active':'','data-filter="'+v+'" aria-pressed="'+(filter===v)+'"')).join('')+'</div><span class="br-lobby-hint">함께 풀고, 함께 성장해요</span></div><div class="br-room-grid">'+(rooms.length?rooms.map(listedRoom).join(''):'<div class="br-empty-lobby br-lobby-empty"><h2>'+(lobby?(filter==='playing'?'진행 중인 대전이 없어요':filter==='open'?'입장 가능한 방이 없어요':'아직 열린 대전방이 없어요'):'대전방을 찾고 있어요')+'</h2><p>'+(lobby?'방을 만들고 친구와 첫 대전을 시작해 보세요.':'잠시만 기다려 주세요.')+'</p></div>')+'</div>';}
// Solo festival visuals use only confirmed scores. Never affect grading or timing.
const festivalRuns=new Map();
let festivalFast=new Set(),festivalPass=null,festivalBanner='',festivalRound=-1;
function trackFestival(previous,changed){
 if(changed||castleMode()||room.status==='waiting'){
  festivalRuns.clear();festivalFast.clear();festivalPass=null;festivalBanner='';festivalRound=-1;
 }
 if(castleMode()||room.status!=='playing'||changed)return;
 if(previous.round!==room.round)festivalFast.clear();
 if(!room.revealUntil||previous.revealUntil||room.round!==previous.round||room.soloMode||festivalRound===room.round)return;
 if(festivalRound!==room.round-1)festivalRuns.clear();
 festivalRound=room.round;
 const times=[],former=Math.max(0,...previous.members.filter(m=>!m.left).map(m=>m.score));
 for(const m of room.members){
  const old=previous.members.find(p=>p.id===m.id);
  if(!old||m.left||m.score!==old.score+1){festivalRuns.delete(m.id);continue;}
  festivalRuns.set(m.id,(festivalRuns.get(m.id)||0)+1);
  if(Number.isFinite(m.ms-old.ms))times.push([m.id,m.ms-old.ms]);
 }
 const fastest=Math.min(...times.map(t=>t[1]));
 festivalFast=new Set(times.filter(t=>t[1]===fastest).map(t=>t[0]));
 const current=room.members.filter(m=>!m.left).sort((a,b)=>b.score-a.score);
 const first=current[0];
 festivalPass=former>0&&first&&current[1]&&first.score>current[1].score&&previous.members.some(m=>m.id!==first.id&&m.score===former)?first.id:null;
}
function festivalClass(p){
 const streak=festivalRuns.get(p.id)||0;
 return (streak>=5?'fest-gold ':streak>=3?'fest-fire ':'')+(room.revealUntil&&festivalFast.has(p.id)?'fest-fast ':'')+
 (room.revealUntil&&festivalPass===p.id?'fest-pass ':'');
}
function festivalPaper(){
 return '<div class="fest-paper" aria-hidden="true">'+Array.from({length:32},(_,i)=>'<i style="left:'+((i*37)%100)+'%;--lag:'+((i*17)%23)/20+'s;--turn:'+((i%5)-2)*13+'px"></i>').join('')+'</div>';
}
function festivalResults(members,time){
 if(room.soloMode||room.reason)return '';
 let rank=0;
 const podium=[],crowd=[];
 const active=members.filter(m=>!m.left);
 active.forEach((m,i)=>{
  if(!i||m.score!==active[i-1].score||time(m)!==time(active[i-1]))rank=i+1;
  if(rank>3){crowd.push(m);return;}
  if(!podium[rank])podium[rank]=[];
  podium[rank].push(m);
 });
 const steps=[2,1,3].filter(n=>podium[n]).map(n=>{
  const group=podium[n];
  return '<div class="fest-step place-'+n+'"><div class="fest-winners">'+group.map(art).join('')+'</div><div class="fest-plinth"><b>'+(group.length>1?'공동 ':'')+n+'위</b><strong>'+group.map(m=>esc(m.name)).join(' · ')+'</strong></div></div>';
 }).join('');
 if(!steps)return '';
 return '<section class="fest-prize" aria-label="병아리 대축제 시상식"><div class="fest-title"><small>CHICK FESTIVAL</small>병아리 대축제</div>'+
 '<div class="fest-stand">'+steps+'</div><div class="fest-crowd">'+crowd.map(art).join('')+'</div>'+festivalPaper()+
 '<div class="cb-fireworks" aria-hidden="true">'+[0,1,2,3].map(i=>'<i style="--n:'+i+'">'+Array.from({length:12},(_,j)=>'<b style="--angle:'+j*30+'deg"></b>').join('')+'</i>').join('')+'</div></section>';
}
function polishRewards(){
 const reward=root.querySelector('.br-result-reward:not(.is-empty)');
 if(!reward||reward.dataset.shown||matchMedia('(prefers-reduced-motion:reduce)').matches||!window.IntersectionObserver)return;
 reward.dataset.shown='1';
 const observer=new IntersectionObserver(entries=>{
  if(!entries.some(e=>e.isIntersecting&&e.intersectionRatio>=.45))return;
  observer.disconnect();
  reward.classList.add('br-earned');
  for(const el of reward.querySelectorAll('strong')){
   const node=el.firstChild, original=node.textContent, value=Number(original);
   if(!Number.isFinite(value)||value<=0)continue;
   const start=performance.now();
   function step(now){
    if(!el.isConnected)return;
    const f=Math.min(1,Math.max(0,(now-start)/630));
    node.textContent=f===1?original:'+'+Math.round(value*(1-(1-f)**3));
    if(f<1)requestAnimationFrame(step);
   }
   requestAnimationFrame(step);
  }
 },{threshold:.45});
 observer.observe(reward);
 rewardObserver?.disconnect();
 rewardObserver=observer;
}
let rewardObserver;
function festivalScene(){
 const prize=root.querySelector('.fest-prize');
 if(prize){
  if(lastCeremony===room.id)prize.classList.add('fest-settled');
  lastCeremony=room.id;
 }
 if(room.status!=='playing'||!room.question||room.revealUntil||room.soloMode)return;
 const word=room.round===0?'START!':room.round===room.settings.count-1?'FINAL ROUND':'';
 if(!word||festivalBanner===word)return;
 festivalBanner=word;
 const arena=root.querySelector('.br-farm-arena');
 if(!arena||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 const banner=document.createElement('div');banner.className='fest-banner';
 banner.innerHTML='<b>'+word+'</b>'+festivalPaper();
 arena.append(banner);setTimeout(()=>banner.remove(),1450);
}
const meadowBreeze='<span class="fest-wind" aria-hidden="true"><i></i><b></b><b></b></span>';
function podiums(){return '<div class="br-stage '+(isRaid(room)?'br-raid-stage '+(room.settings.game==='zombie'?'br-zombie ':''):'')+'br-seats-'+room.capacity+'">'+Array.from({length:room.capacity},(_,seat)=>{const p=room.members.find(m=>m.seat===seat&&!m.left);return '<div class="br-podium '+(p?'is-occupied':'is-empty')+(p?.ready?' is-ready':'')+(p?.id===room.host?' is-host':'')+'" data-seat="'+seat+'" aria-label="'+(seat+1)+'번 자리'+(p?' '+esc(p.name):' 비어 있음')+'"><div class="br-character">'+(p?'<div class="br-bubble" data-bubble="'+esc(p.id)+'"></div>'+btn(art(p)+'<canvas width="0" height="0" aria-hidden="true"></canvas>',p.id===room.me?'person':'friendMotion','br-avatar-button','style="--br-foot-gap:'+(podiumFootGaps[(p.image||'title-chick.png').split('/').pop().replace(/\.webp$/,'.png')]??9)+'%" data-person="'+esc(p.id)+'" aria-label="'+esc(p.name)+(' 입장 애니메이션 다시 보기')+'"'):'<span class="br-sprout" aria-hidden="true"><i></i><i></i></span>')+'</div><div class="br-platform"><span class="br-grass-tuft" aria-hidden="true"></span><span class="br-farm-flower" aria-hidden="true"></span><span class="br-farm-dust" aria-hidden="true"></span></div><span class="br-front-blooms" aria-hidden="true"><i></i><i></i></span><strong '+(p?'role="button" tabindex="0" data-br="person" data-person="'+esc(p.id)+'" aria-label="'+esc(p.name)+' 정보 보기"':'')+'>'+(p?(p.id===room.host?'<span class="br-crown" role="img" aria-label="방장"><svg viewBox="0 0 28 25" aria-hidden="true" focusable="false"><path d="M5 18 2.8 7.8Q2.4 5.8 4.1 6.9L9 10.2 12.3 3.8Q14 1.2 15.7 3.8L19 10.2 23.9 6.9Q25.6 5.8 25.2 7.8L23 18Q14 21 5 18Z" fill="#F5CE79"/><path d="m5.1 8.9 3.6 2.5q1.1.8 1.7-.5L14 4.4l3.6 6.5q.6 1.3 1.7.5l3.6-2.5-1.7 7.8q-7.2 2-14.4 0Z" fill="#FFE8A6"/><rect x="5" y="17" width="18" height="5" rx="2.5" fill="#EAB96E"/><rect x="6" y="17" width="16" height="2.8" rx="1.4" fill="#F8D990"/><circle cx="3.5" cy="6.5" r="2.2" fill="#FFE5A0"/><circle cx="14" cy="3.4" r="2.5" fill="#FFE9AB"/><circle cx="24.5" cy="6.5" r="2.2" fill="#FFE5A0"/><ellipse cx="13.4" cy="12.4" rx="1.6" ry="2" fill="#E8B273"/></svg></span> ':'')+esc(p.name)+(p.id===room.me?' <small>나</small>':''):'<span class="br-vacant-label">'+String(seat+1).padStart(2,'0')+'</span>')+'</strong><p>'+(p?(p.online?'Lv.'+(p.level||1)+(p.title?' · '+esc(p.title):''):'재접속 중'):'')+'</p></div>';}).join('')+meadowBreeze+'</div>';}
function castleMode(){
 return room?.settings?.game==='castle';
}
const teamLabel=side=>side==='blue'?'블루':'레드';
function castleRoster(side,waitingRoom){
 const members=room.members.filter(m=>m.side===side&&!m.left);
 return '<div class="cb-roster">'+members.map(m=>{
  const loading=!waitingRoom&&room.preparing&&!room.soloMode;
  const pending=loading&&m.online!==false&&!m.loaded;
  const status=m.online===false?'재접속 중':room.spectator&&room.status==='waiting'?(m.ready?'준비 완료':'대기 중'):loading?(pending?'로딩 중':'완료'):waitingRoom?(m.ready?'준비 완료':'대기 중'):m.score+'점';
  const ready=waitingRoom&&m.online!==false&&m.ready;
  return '<div class="cb-knight '+(pending?'cb-loading ':'')+(ready?'cb-ready ':'')+(m.id===room.me?'cb-me':'')+'">'+(waitingRoom?'<span class="cb-pennant" aria-hidden="true"></span>':'')+'<div>'+art(m)+(waitingRoom?'<canvas width="0" height="0" aria-hidden="true"></canvas><button type="button" class="cb-replay" data-br="replay" aria-label="'+esc(m.name)+' 입장 애니메이션 다시 보기"></button>':'')+'<span class="br-bubble" data-bubble="'+esc(m.id)+'"></span></div><b '+(waitingRoom?'role="button" tabindex="0" data-br="person" data-person="'+esc(m.id)+'"':'')+'>'+esc(m.name)+'</b><small>'+(m.id===room.me?'나 · ':'')+(ready?'준비':status)+'</small></div>';
 }).join('')+'</div>';
}
// Draw in a shared 720 x 240 battlefield, mirrored for the blue fortress.
let citadel,lastCeremony;
// The sheet contains the original torch and its two animated tongues.
// Share the decoded artwork while each field keeps its own animation clock.
let torchSheet,torchBitmap
function drawTorches(){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
 const fields=root.querySelectorAll('.cb-embers.burning:not([data-lit])')
 if(!fields.length&&!root.querySelector('.cb-scars.broken'))return
 if(!torchSheet){
  torchSheet=new Image()
  torchSheet.src='./images/battle/torch.webp'
  // Keep a decoded copy ready for the first hit below 25% HP.
  if(window.createImageBitmap)torchSheet.addEventListener('load',()=>{
   createImageBitmap(torchSheet).then(bitmap=>{torchBitmap=bitmap}).catch(()=>{})
  },{once:true})
  else torchSheet.decode?.().catch(()=>{})
 }
 for(const field of fields){
  field.dataset.lit='pending'
  const start=performance.now()
  const light=()=>{
   if(!field.isConnected||!torchSheet.naturalWidth)return
   const canvas=document.createElement('canvas'),g=canvas.getContext('2d')
   if(!g)return
   const w=field.clientWidth,h=field.clientHeight
   if(!w||!h){delete field.dataset.lit;return}
   const scale=Math.min(3,devicePixelRatio||1)
   canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale)
   g.scale(canvas.width/w,canvas.height/h)
   canvas.style.cssText='display:block;width:100%;height:100%'
   const flames=[[.17,.22,.22,0],[.59,.22,.26,250],[.48,.36,.17,380]]
   let last=-1
   function paint(now){
    if(!canvas.isConnected)return
    requestAnimationFrame(paint)
    if(now-last<15)return
    last=now
    const t=Math.max(0,now-start),frame=Math.floor((t%720)*44/720)
    g.clearRect(0,0,w,h)
    for(const [left,bottom,height,delay] of flames){
     const phase=1-Math.abs(((t+delay)%920)/460-1)
     const a=1-Math.pow(1-phase,2.3),size=height*h/36
     g.save()
     g.translate(left*w,(1-bottom)*h)
     g.transform(size,0,-Math.tan(.20944*a)*(1+.3*a)*size,(1+.3*a)*size,0,0)
     g.drawImage(torchBitmap||torchSheet,frame%11*168,Math.floor(frame/11)*192,168,192,-14,-54,56,64)
     g.restore()
    }
   }
   field.replaceChildren(canvas);field.dataset.lit='yes';paint(start)
  }
  if(torchSheet.complete)light()
  else torchSheet.addEventListener('load',light,{once:true})
 }
}
function drawSiege(){
 drawTorches()
 const fields=root.querySelectorAll('.cb-live .cb-field:has(.cb-shot),.cb-panorama .cb-field:has(.fallen)');
 if(!fields.length)return;
 if(!citadel){
  citadel=new Image();
  citadel.src='./images/battle/citadel-v1.webp';
 }
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 for(const field of fields){
  if(field.querySelector(':scope > canvas'))continue;
  const canvas=document.createElement('canvas');
  const scale=Math.min(2,Math.max(1,Math.ceil(field.clientWidth*devicePixelRatio/3)/120));
  canvas.width=Math.round(360*scale);canvas.height=Math.round(240*scale);
  canvas.setAttribute('aria-hidden','true');
  const g=canvas.getContext('2d');
  if(!g)continue;
  field.append(canvas);
  const blue=!!field.closest('.cb-blue'),fall=!!field.querySelector('.fallen');
  g.scale(scale,scale);
  if(blue){g.translate(360,0);g.scale(-1,1);}
  g.translate(-360,0);
  const shotId=room?.id+"/"+room?.round;let sounded=false;
  const finalScene=field.closest(".cb-panorama");
  const start=performance.now();
  function frame(now){
   if(!canvas.isConnected)return;
   const t=reduced||finalScene?2:(now-start)/1000;
   if(t<.45){requestAnimationFrame(frame);return;}
   if(!citadel.naturalWidth){
    if(!citadel.complete)requestAnimationFrame(frame);
    return;
   }
   g.clearRect(360,0,360,240);
   paintImpact(g,citadel,blue,fall,t-.45);
   if(!sounded&&!finalScene&&!room?.spectator&&room?.id+"/"+room?.round===shotId){
    sounded=true;window.HSMBattleAudio?.wall(shotId,fall||room.castle?.red===0||room.castle?.blue===0)
   }
   if(t<(fall?1.88:1.4))requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
 }
}
const siegeParticles=(()=>{
let seed=234,rand=()=>((seed=seed*16807%2147483647)/2147483647),particles=Array.from({length:132},()=>[rand(),rand(),rand(),rand(),rand()])
return particles;})();
const siegeHalos=new Map()
function siegeGlow(g,x,y,r,f){
 if(!(r>0))return
 const size=r<=36?96:r<=96?192:384,key=f+size
 let sprite=siegeHalos.get(key)
 if(!sprite){
  sprite=document.createElement('canvas');sprite.width=sprite.height=size
  const ink=sprite.getContext('2d'),h=size/2,fade=ink.createRadialGradient(h,h,0,h,h,h)
  fade.addColorStop(0,f);fade.addColorStop(1,f.slice(0,7)+'00')
  ink.fillStyle=fade;ink.fillRect(0,0,size,size)
  if(siegeHalos.size>=80)siegeHalos.clear()
  siegeHalos.set(key,sprite)
 }
 g.drawImage(sprite,x-r,y-r,2*r,2*r)
}
// Clip each fortress once at the same 2x resolution as the impact canvas.
const fortressLayers=new Map()
function fortressLayer(img,blue){
 if(fortressLayers.has(blue))return fortressLayers.get(blue)
 const layer=document.createElement('canvas')
 layer.width=720;layer.height=480
 const ctx=layer.getContext('2d')
 ctx.setTransform(2,0,0,2,-720,0)
 let base=new Path2D("M433 180L444 110L450 80L449 39L507 40L510 0L585 0L585 12L680 12L680 37L645 37L692 50L700 105L694 178L647 185L480 185Z")
 ctx.clip(base)
 if(blue){ctx.translate(720,0);ctx.scale(-1,1)}
 ctx.drawImage(img,0,0,720,240)
 fortressLayers.set(blue,layer)
 return layer
}
const siegeBricks=new Map()
const siegeSmoke=document.createElement('canvas')
siegeSmoke.width=360; siegeSmoke.height=240
function paintImpact(g,img,blue,fall,d){
 const glow=(...args)=>siegeGlow(g,...args)
const particles=siegeParticles;
function block(x,y,w,h,a,col){
 const key=col+':'+w+':'+h
 let brick=siegeBricks.get(key)
 if(!brick){
  brick=document.createElement('canvas')
  brick.width=Math.ceil(w*2);brick.height=Math.ceil(h*2)
  const ctx=brick.getContext('2d')
  ctx.scale(2,2)
  ctx.beginPath();ctx.roundRect(0,0,w,h,1);ctx.fillStyle='#502d45';ctx.fill()
  ctx.beginPath();ctx.roundRect(1,1,w-2,h*.7,1);ctx.fillStyle=col;ctx.fill()
  ctx.fillStyle='#ffe1a0';ctx.fillRect(2,1,w-4,1)
  siegeBricks.set(key,brick)
 }
 g.save();g.translate(x,y);g.rotate(a);g.drawImage(brick,-w/2,-h/2,brick.width/2,brick.height/2);g.restore()
}
let clip=(v)=>Math.min(1,Math.max(0,v))
const a=d, t=d, glowTime=1.36;
if(fall){
 g.save();g.beginPath();g.rect(420,0,300,181);g.clip();g.translate(420,0);g.scale(blue?2:-2,1);g.drawImage(img,(blue?300:270)*img.width/720,0,150*img.width/720,img.height,blue?0:-150,0,150,240)
 g.restore()
 const layer=fortressLayer(img,blue)
 for(let i=0;i<12;i++)for(let j=0;j<11;j++){
 let [u,v,w,m]=particles[i*11+j],x=430+i*23,y=j*17,age=Math.max(0,d-.12*u-.022*j-.075*Math.sin(i*1.7)),dy=740*age*age-90*v*age
 if(y+dy>186)continue
 g.save();g.translate(x+11+(m-.5)*age*92,y+9+dy);g.rotate((w-.5)*age*3);g.translate(-x-11,-y-9);g.drawImage(layer,2*(x-360),2*y,46,34,x,y,23,17);g.restore()
 }
 particles.slice(0,100).forEach(([u,v,w,m,a],i)=>{
 let x=564+(u-.5)*224,y=181-v*48*(1-Math.abs(u-.5)*1.7),age=d-.22*w;if(age<0)return
 let h=Math.max(0,1-age/.71)
 block(x+(1-u)*h*42,y-h*(75*v+90*Math.sin(Math.PI*h)),10+w*16,7+a*9,(m-.5)*(1+8*h),['#ce9156','#d8ad89','#975361','#975045','#b68e75','#ecce99'][i%6])
 })
}
if(a<.93){
 const electric=g.canvas?.closest('.cb-field')?.querySelector('.cb-strike');
 const flash=electric?'#93efffff':'#ffb43aff';
 glow(560,130,Math.max(0,178-382*a),flash)
 glow(560,130,Math.max(0,93-325*a),'#fffde1ff')
 if(a<.36){
  g.save();g.globalAlpha=.8*(1-a/.36);g.strokeStyle=electric?'#e2ffff':'#ffedac';g.lineWidth=4-9*a;
  g.beginPath();g.ellipse(560,154,22+342*a,7+92*a,0,0,Math.PI*2);g.stroke();g.restore()
 }
 particles.slice(0,92).forEach(([u,v,w,m],i)=>{
 let x=560+Math.cos(6.28*u)*v*315*a,y=130+Math.sin(6.28*u)*v*350*a+260*a*a
 if(a<.93&&y<200){g.globalAlpha=clip(1-a);if(i%4==0)block(x,y,12,8,9*a*u,'#bc8342');else glow(x,y,3+8*m,i%2?flash:'#fff5a5ff');g.globalAlpha=1}
 })
}
// Only the soft smoke is composited at scene scale. Keep sharp debris at display scale.
if(fall&&d<glowTime){
 const fog=siegeSmoke.getContext('2d')
 fog.clearRect(0,0,360,240)
 fog.globalAlpha=clip(1-d/glowTime)*.78
 for(let i=0;i<68;i++){
  const [u,v,w]=particles[i],age=d-.5*v
  if(age>0)siegeGlow(fog,200+(u-.5)*(140+130*age),177-age*(40+90*w),30+37*age,i%2?'#64455fff':'#f2bd87ff')
 }
 g.drawImage(siegeSmoke,360,0)
}
if(fall&&d>.97)for(let i=0;i<14;i++){let x=477+13*i,r=10+6*Math.sin(8*t+i);glow(x,172,r+6,'#ff5500fe');glow(x,172,r*.66,'#fff537ff')}
}
function fortress(hp){
 const stage=hp===0?'fallen':hp<=250?'burning':hp<=500?'broken':hp<=750?'cracked':'';
 const ruin=stage==='burning',roof=ruin||stage==='broken';
 const cracks='M115 124l12 -3 6 -12 7 -3m-15 36 12 4 5 -4 M254 127l-12 -5 -5 -9 -8 1 M266 117l8 -2 6 -9 M107 110l11 12 -7 8 13 9 -7 18 14 9 -4 12 M117 155l-17 -7 -6 5 M263 106l-8 10 9 14 -10 8 8 11 -8 22 M262 149l16 -11 10 5 M186 62l8 9 -5 8 8 11';
 const rubble=ruin?'M94 160l14 -7 20 7 8 -12 14 11 9 21H82Z':'M210 44l12 -5 12 7 11 -8 7 13 -5 8 -36 -3Z';
 return '<div aria-hidden="true" class="cb-keep '+stage+'"></div>'+
  (stage&&hp>0?'<div aria-hidden="true" class="cb-scars '+stage+'">'+
   (roof?'<div class="cb-sky"></div>':'')+
   '<svg viewBox="0 0 360 240" fill="none" stroke-linejoin="round">'+
   '<path d="'+cracks+'" stroke="#ffda97" opacity=".78" stroke-width="3.4" transform="translate(1.6 1.5)"/><path d="'+cracks+'" stroke="#502624" stroke-width="2.9"/>'+
   (roof?'<path d="'+rubble+'" fill="#93503f" stroke="#542e3a" stroke-width="4"/>'+
    (ruin?'<path d="M85 165l19 -9 14 7 -7 12z M126 159l12 -11 14 16 -18 7z M109 176l13 -12 17 13z" fill="#ebb375" stroke="#653742" stroke-width="3"/>':''):'')+
   '</svg>'+(roof?'<div class="cb-smoke"><i></i><i></i><i></i></div>':'')+'</div>':'')+
  (ruin?'<div aria-hidden="true" class="cb-embers burning"><i></i><i></i><i></i></div>':'');
}
function siegeType(effect=''){
 if(effect.includes('합동'))return 'meteor';
 if(effect.includes('번개'))return 'bolt';
 if(effect.includes('대포'))return 'cannon';
 return effect.includes('속공')?'fire':'arrow';
}
const lightning='<path d="M178 -9L138 66 170 60 143 98 164 93 153 140 206 71 183 75 226 35 186 44 212 -9Z" fill="#fff" stroke="#57dfff" stroke-width="5"/><path d="M160 64l-29 14 -12 25 M195 51l26 22 21 -1" stroke="#d5ffff" stroke-width="4" fill="none"/>';
function projectile(effect,side){
 const type=siegeType(effect);
 const fire=type==='fire',meteor=type==='meteor',cannon=type==='cannon';
 const arrow='<path d="M-83 -3H-18V3H-83L-104 13 -98 0 -104 -13Z" fill="#ffda6b" stroke="#552432" stroke-width="3"/><path d="M3 0L-30 -13 -24 0 -30 13Z" fill="white" stroke="#402440" stroke-width="4"/>';
 const core='siege-core-'+side, trail='siege-tail-'+side;
 const paint='<defs><radialGradient id="'+core+'" cx="32%" cy="22%" r="80%"><stop stop-color="#f9e9cf"/><stop offset=".22" stop-color="#96797b"/><stop offset=".46" stop-color="#614250"/><stop offset=".8" stop-color="#271934"/><stop offset="1" stop-color="#db6325"/></radialGradient><linearGradient id="'+trail+'"><stop stop-color="#d93200" stop-opacity="0"/><stop offset=".57" stop-color="#ff660a"/><stop offset="1" stop-color="#fff28a"/></linearGradient></defs>';
 const flame='<path d="M-154 -4 Q-102 1 -54 -15 L-95 -25 Q-45 -21 -11 -22 A23 23 0 0 1 -8 23 Q-62 18 -119 29 L-67 11Z" fill="url(#'+trail+')"/><path d="M-94 0 Q-60 0 -16 -12L-12 13Z" fill="#fff6a2"/><path d="M-45 -29l13 2 M-58 27l8 -1 M-106 14l17 -3" stroke="#fff0a3" stroke-width="2.5" stroke-linecap="round"/>';
 const rock='<circle r="22" fill="url(#'+core+')" stroke="#ffcf60" stroke-width="2.5"/><path d="M-17 -6Q-13 -16 -4 -16" fill="none" stroke="#fff4bd" stroke-width="2.5" stroke-linecap="round"/>';
 const sprite=meteor?'<g transform="scale(1.65)">'+flame+rock+'<path d="M-12 -16L-6 -7 -8 -4 -4 0 -10 8 -9 14 M-4 0L4 1 6 5 14 7" fill="none" stroke="#ffaf47" stroke-width="2"/></g>':
  cannon?flame+rock:type==='bolt'?'':(fire?flame:'')+arrow;
 const bolt=effect.includes('번개')?'<g class="cb-strike">'+lightning+'</g>':'';
 const extra=meteor&&effect.includes('대포')?'<g class="cb-fly cannon">'+rock+'</g>':'';
 return '<div aria-hidden="true" class="cb-shot '+type+'"><svg viewBox="0 0 360 240">'+paint+extra+
  (sprite?'<g class="cb-fly '+type+'">'+sprite+'</g>':'')+bolt+'</svg></div>';
}
function castleBoard(waitingRoom=false){
 const state=room.castle||{};
 const me=room.members.find(m=>m.id===room.me);

 const sides=['blue','red'].map(side=>{
  const hp=state[side]??1000;
  const attacker=side==='red'?'blue':'red';
  const damage=Number(state.damage?.[attacker])||0;
  const effect=state.effects?.[attacker]||'';
  const shot=damage&&room.revealUntil&&room.status==='playing'?projectile(effect,side)+'<div class="cb-hit">'+esc(effect)+' −'+damage+'</div>':'';
  return '<section class="cb-side cb-'+side+'"><div class="cb-health"><div><b>'+teamLabel(side)+(me?.side===side?' · 내 팀':'')+'</b><strong>'+hp+' HP</strong></div><div class="cb-meter">'+(shot?'<span aria-hidden="true" style="left:'+hp/10+'%;width:'+Math.min(damage,1000-hp)/10+'%"></span>':'')+'<i style="width:'+hp/10+'%"></i></div></div><div class="cb-field">'+fortress(hp)+shot+'</div>'+castleRoster(side,waitingRoom)+'</section>';
 }).join('');
 return '<div data-volley="'+esc(JSON.stringify([room.id,room.round,room.revealUntil,state.blue,state.red]))+'" class="cb-board'+(waitingRoom?' cb-camp':'')+'">'+sides+(!waitingRoom&&!room.spectator&&room.status==='playing'?'<div id="brChatMount" class="battle-picker"></div>':'<span class="cb-versus">VS</span>')+'</div>'+
 (waitingRoom?teamControls()+'<div class="cb-tools">'+'<details><summary>캐슬 배틀 규칙</summary><p>상대 성을 먼저 무너뜨리거나 마지막 문제 뒤 체력이 더 높으면 승리해요. 두 성이 동시에 무너지면 체력을 초과한 피해까지 합친 누적 공격량으로 승패를 정해요. 누적 공격량도 같으면 무승부예요.</p><p>정답은 공격, 오답은 0점이에요. 3연속은 대포, 5연속은 번개, 가장 빠른 정답은 속공, 팀원 전원이 맞히면 합동 공격이에요. 1대2에서는 혼자 맞혀도 같은 추가 피해를 줘요.</p><p>성 파괴로 일찍 끝나도 포인트와 하루 보상 한도는 설정한 문제 수 기준이에요. 경험치와 학습 기록은 실제 출제된 문제 기준이에요.</p><p>팀 공격력은 인원수로 나누고 문제 수에 맞춰 보정해요. 팀 변경 시 모두 다시 준비해주세요.</p></details></div>':'');
}
function teamSheet(){
 const members=room.members.filter(m=>!m.left);
 if(members.length<2)throw Error('친구가 입장하면 팀을 편성할 수 있어요.');
 const teams=Object.fromEntries(members.map(m=>[m.id,m.side]));
 sheet('팀 편성','<div id="cbChoices"></div><p id="cbCount" role="status"></p><div class="cb-actions">'+btn('랜덤 배정','shuffle','br-quiet')+btn('팀 확정','saveTeams','br-primary')+'</div>');
 const draw=()=>{
  $('cbChoices').innerHTML=members.map(m=>'<div class="cb-choice"><strong>'+esc(m.name)+'</strong>'+['blue','red'].map(side=>'<button type="button" class="cb-'+side+'" data-id="'+esc(m.id)+'" data-side="'+side+'" aria-pressed="'+(teams[m.id]===side)+'">'+teamLabel(side)+'</button>').join('')+'</div>').join('');
  const blue=Object.values(teams).filter(side=>side==='blue').length;
  const ok=Math.abs(blue*2-members.length)<=1;
  $('cbCount').textContent='블루 '+blue+'명 · 레드 '+(members.length-blue)+'명'+(ok?'':' · 인원 차이는 1명까지 가능해요.');
  modal.querySelector('[data-br="saveTeams"]').disabled=!ok;
 };
 $('cbChoices').onclick=e=>{const b=e.target.closest('[data-side]');if(b){teams[b.dataset.id]=b.dataset.side;draw();}};
 modal.querySelector('[data-br="shuffle"]').onclick=e=>{
  e.stopPropagation();
  const order=members.slice();
  for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  const first=Math.random()<.5?0:1;
  order.forEach((m,i)=>{teams[m.id]=(i+first)%2?'blue':'red';});draw();
 };
 $('cbChoices').teams=teams;
 draw();
}
function teamMark(m){
 return m?.side==='blue'||m?.side==='red'?'<span class="cb-mark cb-'+m.side+'">'+teamLabel(m.side)+'</span>':'';
}
function castleResults(me,place,tied,total){
 const state=room.castle||{},stats=state.stats||{};
 const doubleKO=state.blue===0&&state.red===0&&!state.forfeit;
 const winner=state.blue===state.red?(doubleKO&&state.tiebreakWinner||''):state.blue>state.red?'blue':'red';
 const comparison=doubleKO&&state.totalDamage?
  '<div class="cb-tiebreak"><b>동시 파괴 · '+(winner?'누적 공격량으로 결정':'누적 공격량 동점')+'</b><span>블루 '+esc(state.totalDamage.blue)+'　:　레드 '+esc(state.totalDamage.red)+'</span></div>':'';
 const side=me&&!me.left&&['blue','red'].includes(me.side)?me.side:'';
 const mode=state.forfeit?'stop':!winner?'draw':!side?'neutral':side===winner?'win':'loss';
 const title={win:teamLabel(winner)+' 팀 승리!',loss:teamLabel(side)+' 팀 패배',draw:'무승부',stop:'대전 중단',neutral:teamLabel(winner)+' 팀 승리!'}[mode];
 const score=me?.score||0;
 const field=['blue','red'].map(t=>{
  const hp=state[t]??1000;
  return '<div class="cb-'+t+'"><div class="cb-field">'+fortress(hp)+(hp===0?'<div class="cb-ashes" aria-hidden="true"><div class="cb-smoke"><i></i><i></i><i></i></div></div>':'')+'</div><div class="cb-tally"><b>'+teamLabel(t)+(side===t?' · 나':'')+'</b><strong>'+hp+' HP</strong></div></div>';
 }).join('');
 const members=room.members.filter(m=>!m.left&&m.score>0);
 function award(label,value,format){
  const best=Math.max(...members.map(value));
  if(!Number.isFinite(best))return '';
  const leaders=members.filter(m=>value(m)===best);
  const names=leaders.map(m=>esc(m.name)).join(' · ');
  if(label==='MVP')return '<div class="cb-champion"><div class="cb-portraits">'+leaders.map(art).join('')+'</div><div><b>★ '+(leaders.length>1?'공동 ':'')+'MVP</b><strong>'+names+'</strong><small>공격 기여도 '+best+'점</small></div></div>';
  return '<div><small>'+label+'</small><strong>'+names+'</strong><span>'+format(best)+'</span></div>';
 }
 const awards=members.length&&!state.forfeit?
  award('MVP',m=>stats[m.id]?.points??-Infinity,String)+
  '<div class="cb-awards">'+award('번개 손',m=>-m.ms/m.score,v=>'평균 '+(-v/1000).toFixed(2)+'초')+
  award('명사수',m=>m.score,v=>v+'개 정답')+award('콤보왕',m=>stats[m.id]?.best??-Infinity,v=>v+'연속')+'</div>':'';
 const fireworks=mode==='win'?'<div class="cb-fireworks" aria-hidden="true">'+Array.from({length:4},(_,i)=>
  '<i style="--n:'+i+'">'+Array.from({length:16},(_,j)=>'<b style="--angle:'+j*22.5+'deg"></b>').join('')+'</i>').join('')+'</div>':'';
 return '<section class="cb-outcome cb-'+mode+'">'+
   '<div class="cb-banner">'+(mode==='win'?sticker('crown'):'')+'<span>'+({win:'VICTORY',loss:'DEFEAT',draw:'DRAW',stop:'GAME OVER',neutral:'RESULT'})[mode]+'</span><h2>'+title+'</h2></div>'+
   '<div class="cb-panorama">'+field+fireworks+'</div>'+comparison+awards+'</section>'+
   (state.forfeit?'<div class="cb-stopped">출제된 문제 '+total+'개 · 대전 중단으로 보상 없음</div>':'<div class="cb-personal">'+art(me)+'<div><b>'+esc(me?.name)+' · 개인 '+(place?(tied?'공동 ':'')+place+'위':'순위 없음')+'</b><small>정답 '+score+'/'+total+' · '+Math.round(score/Math.max(total,1)*100)+'% · '+((me?.ms||0)/1000).toFixed(1)+'초</small></div></div>');
}
function waiting(){const members=room.members.filter(m=>!m.left),me=members.find(m=>m.id===room.me),balanced=!castleMode()||Math.abs(members.filter(m=>m.side==='blue').length*2-members.length)<=1,soloRaid=isRaid(room)&&room.capacity===1,ready=balanced&&members.length>=(soloRaid?1:2)&&members.every(m=>m.ready&&m.online),hint=!balanced?'두 팀 인원 차이를 1명 이내로 맞춰주세요.':soloRaid?(me?.ready?'혼자 도전할 준비가 됐어요':'준비 완료 후 시작해주세요'):members.length<2?'한 명 더 입장하면 시작할 수 있어요':members.some(m=>!m.online)?'친구의 연결을 기다리고 있어요':!ready?'모두 준비하면 시작할 수 있어요':room.settings.game==='dragon'&&room.settings.level>=2?'강공격은 전원이 맞혀야 막아요':room.host===room.me?'모두 준비됐어요. 대전을 시작하세요':'방장이 대전을 시작할 거예요';return budgetLine()+'<div class="br-wait-layout"><section class="br-stage-card"><div class="br-section-head"><div><h2>'+(room.spectator?'관전석':'대기실')+'</h2>'+(isRaid(room)?(canManage()?watchButton():'<small>관전 '+room.watchCount+'/3</small>'):'' )+'</div><span class="br-count">'+members.length+' / '+room.capacity+'명</span></div>'+(castleMode()?castleBoard(true):podiums())+'</section><aside id="brChatMount"></aside><div class="br-ready-bar"><div><strong>'+members.filter(m=>m.ready).length+' / '+members.length+'명 준비 완료</strong><p id="brReadyHint">'+hint+'</p></div><div>'+(room.spectator?'':btn(me?.ready?'준비 취소':'준비 완료','ready',me?.ready?'br-ready-selected':'br-ready-outline'))+(room.host===room.me?btn('대전 시작','start','br-start',(ready?'':'disabled ' )+'aria-describedby="brReadyHint"'):'')+'</div></div></div>';}
function farmScoreboard(members){return '<div class="br-farm-scoreboard" aria-label="'+(members.length===2?'대전 점수':'대전 현황')+'">'+(room.round===room.settings.count-1?'<strong>FINAL ROUND</strong>':members.length===2?'<strong>'+members[0].score+' <small>:</small> '+members[1].score+'</strong>':'<strong>'+members.length+'명 대전</strong>')+'</div>';}
function players(){
 if(castleMode())return '<aside class="br-players cb-live">'+castleBoard()+'</aside>';
 const active=room.members.filter(p=>!p.left),lead=Math.max(...active.map(p=>p.score),0),leader=lead>0&&active.filter(p=>p.score===lead).length===1?active.find(p=>p.score===lead)?.id:null;return '<aside class="br-players br-farm-arena '+(room.round===room.settings.count-1?'is-dusk ':'')+(room.preparing?'is-preparing':'')+'"><div class="br-section-head"><h2>함께 대전 중</h2><span>'+room.members.filter(p=>!p.left).length+'명</span></div>'+farmScoreboard(room.members)+'<div class="br-player-grid" data-player-count="'+room.members.length+'" data-density="'+(room.members.length<=2?'duo':room.members.length<=4?'small':'group')+'" style="--player-cols:'+Math.min(4,room.members.length)+'">'+room.members.map(p=>'<div class="br-player '+festivalClass(p)+(p.id===room.me?'is-me ':'')+(p.left?'has-left':p.online===false?'is-reconnecting':'')+(p.answered?' has-answered':'')+(p.loaded?' has-loaded':'')+'" data-player="'+esc(p.id)+'"><div class="br-mini-character" style="--arena-foot-gap:'+(podiumFootGaps[(p.image||'title-chick.png').split('/').pop().replace(/\.webp$/,'.png')]??9)+'%">'+art(p)+'<span class="br-leader" aria-label="단독 1위" '+(p.id===leader?'':'hidden')+'>'+sticker('crown')+'</span>'+'<span class="br-score-pop" aria-live="polite"></span>'+'<div class="br-bubble" data-bubble="'+esc(p.id)+'"></div></div><div class="br-player-copy"><strong>'+esc(p.name)+(p.id===room.me?' <em class="br-self-tag">나</em>':'')+'<i class="br-answer-dot" aria-label="'+(room.preparing?(p.loaded?'준비 완료':'준비 중'):p.answered?'답변 완료':'답변 전')+'"></i></strong><span>'+(p.left?(p.connectionLost?'연결 종료':'나감'):p.online===false?'재접속 중':p.answered?'답변 완료':'풀고 있어요')+'</span></div><span class="br-player-connection">'+(p.left?(p.connectionLost?'연결 종료':'나감'):p.online===false?'재접속 중':'')+'</span><b><span class="br-seat-score">'+p.score+'</span></b><div class="br-player-progress"><i style="width:'+(p.score/room.settings.count*100)+'%"></i></div></div>').join('')+'</div>'+meadowBreeze+'<div id="brChatMount" class="br-game-chat"></div></aside>';}
function recoveryNotice(){return '<div id="brRecovery" class="br-recovery" role="status" aria-live="polite" hidden><span class="br-recovery-light" aria-hidden="true"></span><div><strong id="brRecoveryTitle"></strong><p id="brRecoveryDetail"></p><div id="brSoloActions" class="br-solo-actions" hidden>'+btn('혼자 마무리','continueSolo','br-primary')+btn('대전 종료','endSolo','br-quiet')+'</div></div></div>';}
function updateRecovery(){
 const box=$('brRecovery');if(!box)return;
 const waiting=room?.status==='playing'&&room.preparing,me=room?.members.find(m=>m.id===room.me);
 const missing=(room?.members||[]).filter(m=>!m.left&&m.online===false);
 const solo=room?.soloWaitUntil,actions=$('brSoloActions');
 if(actions){actions.hidden=!room?.canChooseSolo||!!me?.left;actions.querySelectorAll('button').forEach(b=>b.disabled=busy||connectionLost);}
 const warn=me?.unansweredRun===2&&!room.soloMode&&(!me.answered||room.revealUntil)&&!room.finalizing&&room.round+(room.revealUntil?1:0)<room.settings.count;
 box.hidden=!warn&&!waiting&&!connectionLost&&!missing.length&&!room?.soloMode&&!room?.finalizing&&!me?.left;if(box.hidden)return;
 const remaining=solo?Math.max(0,Math.ceil((new Date(solo)-Date.now()-offset)/1000)):0;
 const peers=(room?.members||[]).filter(m=>!m.left&&m.online!==false);
 let title='다음 문제를 준비하고 있어요',detail=peers.filter(m=>m.loaded).length+' / '+peers.length+'명 준비 · 준비된 친구들과 곧 시작해요.';
 if(me?.left){title=me.connectionLost?'내 연결이 종료됐어요':'대전에서 나왔어요';detail='남은 친구들은 계속 진행해요. 방 목록으로 돌아갈 수 있어요.';}
 else if(connectionLost){title='연결을 다시 이어가고 있어요';detail='자동으로 다시 연결해요. 진행 중인 문제 시간은 계속 흐릅니다.';}
 else if(room?.finalizing){title='결과를 정리하고 있어요';detail='마지막 문제를 마쳤어요. 친구의 재접속 확인 후 결과를 확정해요.';}
 else if(room?.soloMode){title='혼자 마무리 · 연습';detail='남은 문제를 풀어보세요. 대전 점수와 보상은 추가되지 않아요.';}
 else if(warn&&!solo){title='2문제 연속 미응답';detail=(waiting||room.revealUntil?'다음':'이번')+' 문제에도 답을 고르지 않으면 자동 퇴장돼요.';}
 else if(waiting&&castleMode()&&!room.canChooseSolo){
  const players=room.members.filter(m=>!m.left);
  const pending=peers.filter(m=>!m.loaded);
  const names=list=>list.map(m=>m.name+(m.id===room.me?'(나)':'')).join(', ');
  title=peers.filter(m=>m.loaded).length+'/'+players.length+'명 로딩 완료';
  detail=[pending.length?'로딩 중 · '+names(pending):'',missing.length?'재접속 중 · '+names(missing):''].filter(Boolean).join('  /  ')||'곧 시작해요.';
 }
 else if(solo){title=remaining?'친구의 재접속을 기다려요':'혼자 남았어요';detail=remaining?remaining+'초 안에 돌아오면 함께 이어가요.':'연습으로 마무리하거나 대전을 종료할 수 있어요. 이번 대전은 보상 없이 종료돼요.';}
 else if(missing.length){title=missing.length===1?(missing[0].name||'친구')+'님 재접속 중':missing.length+'명 재접속 중';detail='대전은 계속돼요. 돌아온 친구는 현재 문제부터 참여해요.';}
 for(const [id,text] of [['brRecoveryTitle',title],['brRecoveryDetail',detail]]){const el=$(id);if(el&&el.textContent!==text)el.textContent=text;}
}
function closedRoom(){return '<section class="br-recovery-end"><img src="./icon-chick-180.png" alt="" width="76" height="76"><span class="br-recovery-eyebrow">잠시 쉬어가요</span><h2>대전이 종료됐어요</h2><p>'+esc(room.reason||'새로운 방에서 다시 만나요.')+'</p><small>친구들과 연결을 확인한 뒤 다시 시작해 주세요.</small>'+btn('방 목록으로 돌아가기','leave','br-primary')+'</section>';}
function playing(){const q=room.question,me=room.members.find(p=>p.id===room.me),reveal=!!room.revealUntil;return recoveryNotice()+'<div class="br-game-layout" data-room="'+esc(room.id)+'"><section class="br-question-card"><div class="br-question-top"><span><em class="br-round-label">ROUND</em> '+(room.round+1)+' <small>/ '+room.settings.count+'</small></span><span id="brTimer" class="br-timer">READY</span></div><div class="br-time-track"><i id="brTimeFill"></i></div>'+(q?'<span class="br-direction">'+esc(modes[q.mode])+'</span><div class="br-prompt">'+esc(q.prompt)+'</div><div class="br-options" data-round="'+esc(room.round)+'">'+q.options.map((o,i)=>btn('<span>'+String.fromCharCode(65+i)+'</span>'+esc(o.text),'answer',(room.choice===o.id?'is-selected ':'')+(reveal&&o.id===q.correctId?'is-correct ':'')+(reveal&&room.choice===o.id&&o.id!==q.correctId?'is-wrong':''),'data-choice="'+esc(o.id)+'" '+(room.answered||reveal||me?.left?'disabled':''))).join('')+'</div><p class="br-answer-note" role="status">'+(reveal?(room.choice===q.correctId?(room.soloMode?'정답 · 연습':'정답 · +1점'):'정답을 확인하고 다음 문제를 준비해요.'):room.answered?'답변 완료! 친구들이 풀고 있어요.':'')+'</p>':'<div class="br-countdown"><span>'+preparationLabel()+'</span><strong id="brCountdown">3</strong><p>모두 같은 시각에 시작해요</p></div>')+'</section>'+players()+'</div>';}
function experienceReceipt(reward){
 const d=reward?.xpDetail;
 if(!d)return '';
 const entries=[
  ['base','기본 경험치'],['correct','정답 · '+Number(d.correct)/2+'개'],
  ['rank',d.rank===5?'개인전 1위':'개인전 2위'],['team',d.team===5?'팀 승리':'팀 무승부'],
  ['three','3연속 정답'],['five','5연속 정답'],['perfect','전문항 정답'],['mvp','캐슬 MVP']
 ];
 const cut=entries.reduce((n,[k])=>n+Number(d[k]||0),0)-Number(reward.xp);
 const rows=entries.filter(([key])=>Number(d[key])>0).map(([key,label])=>'<li><span>'+label+'</span><b>+'+Number(d[key])+' XP</b></li>').join('');
 return '<details class="br-xp-receipt"><summary>경험치 상세 내역</summary><ul>'+rows+(cut>0?'<li><span>일일 한도 조정</span><b>−'+cut+' XP</b></li>':'')+'</ul></details>';
}
function results(){
 const members=room.members.slice().sort((a,b)=>Number(a.left)-Number(b.left)||b.score-a.score||(a.rankMs??a.ms)-(b.rankMs??b.ms));
 const time=p=>p.rankMs??p.ms??0,me=members.find(p=>p.id===room.me),score=me?.score||0,total=castleMode()?(room.review?.length??room.round+1):room.settings.count;
 let place=0,myPlace=null;
 const ranking=members.map((p,i)=>{if(!i||p.score!==members[i-1].score||time(p)!==time(members[i-1])||p.left!==members[i-1].left)place=i+1;if(p.id===room.me&&!p.left)myPlace=place;return '<div class="br-result-row '+(p.id===room.me?'is-me ':'')+(!p.left&&place===1?'is-winner':'')+'"><b class="br-rank">'+(p.left?'—':place)+'</b>'+art(p)+'<div><strong>'+(castleMode()?teamMark(p):'')+esc(p.name)+(p.id===room.me?' <span class="br-me-label">나</span>':'')+'</strong><small>'+(p.left?(p.connectionLost?'연결 종료':'중도 퇴장'):'정답 풀이 '+((p.ms||0)/1000).toFixed(1)+'초'+(castleMode()&&room.castle?.stats?.[p.id]?' · 기여도 '+room.castle.stats[p.id].points+'점':''))+'</small></div><b>'+p.score+'<small>/ '+total+'</small></b></div>';}).join('');
 const tied=me&&!me.left&&members.filter(p=>!p.left&&p.score===score&&time(p)===time(me)).length>1;
 const wrong=(room.review||[]).filter(w=>!w.correct),reward=room.reward,hasReward=reward&&(reward.points>0||reward.xp>0);
 const rewardNote=room.soloMode?'혼자 마무리한 대전은 점수·경험치·완료 횟수에 반영되지 않아요.':!reward?'보상 내역을 확인하고 있어요.':me?.left?'중도 퇴장한 대전은 보상이 지급되지 않아요.':room.reason?'정상적으로 완료되지 않은 대전은 보상이 지급되지 않아요.':reward.eligibleCount===0?'오늘의 문제 수 또는 상대별 보상 횟수에 도달했어요.':'오늘의 게임 보상 한도를 확인해주세요. 4종 합산 400 XP · 30P까지 받아요.';
 const rewardHtml=hasReward?'<div class="br-result-reward"><span>획득 보상</span><div><strong>+'+reward.points+'<small>P</small></strong><strong>+'+reward.xp+'<small>XP</small></strong></div></div>'+experienceReceipt(reward):'<div class="br-result-reward is-empty"><span>'+(reward?'보상 안내':'보상 확인 중')+'</span><p>'+esc(rewardNote)+'</p></div>';
 const rematch=room.nextRoom?btn('다음 대기실 입장','next','br-primary'):room.host===room.me?btn('다시하기','rematch','br-primary')+btn('조건 변경 후 다시하기','editRematch','br-adjust'):btn('재대전 대기','rematch','br-wait-rematch','disabled aria-label="방장이 재대전을 열면 참여할 수 있어요"');
 return '<div class="br-result-layout"><section class="br-result-card br-result-refined">'+(castleMode()?castleResults(me,myPlace,tied,total)+rewardHtml:festivalResults(members,time)+'<div class="br-result-hero"><div class="br-result-avatar">'+art(me)+(myPlace===1&&!room.soloMode?'<span class="br-result-crown">'+sticker('crown')+'</span>':'')+'</div><div><span class="br-eyebrow">'+(castleMode()?'개인 순위':'대전 결과')+'</span><h2>'+(room.soloMode?'연습 종료':myPlace?(tied?'<small>공동</small> ':'')+'<strong>'+myPlace+'</strong><span>위</span>':'대전 종료')+'</h2><p>'+esc(me?.name||'')+' · '+members.length+'명 참여</p></div></div><div class="br-result-metrics"><div><span>맞힌 문제</span><strong>'+score+'<small> / '+total+'</small></strong></div><div><span>정답률</span><strong>'+Math.round(score/Math.max(1,total)*100)+'<small>%</small></strong></div><div><span>정답 풀이</span><strong>'+((me?.ms||0)/1000).toFixed(1)+'<small>초</small></strong></div></div>')+(room.reason?'<p class="br-result-notice">'+esc(room.reason)+'</p>':'')+'<div class="br-ranking-heading"><h3>참가자 순위</h3><span>정답 수 · 풀이 시간 순</span></div><div class="br-rankings">'+ranking+'</div>'+(castleMode()?'':rewardHtml)+'<details class="br-result-rules"><summary>순위와 보상 기준</summary><p>'+(castleMode()?'동시 파괴 시 초과 피해를 포함한 누적 공격량으로 승패를 정해요. 성 파괴로 일찍 끝나도 포인트와 하루 보상 한도는 설정한 문제 수 기준이며 경험치는 출제된 문제 기준이에요.<br>':'')+(room.syncEnabled?'정답 수가 많을수록 높은 순위예요. 정답 수가 같으면 보정된 누적 정답 풀이 시간을 0.5초 구간으로 비교하며, 같은 구간이면 공동 순위예요. (예: 41.5초 이상~42.0초 미만)':'정답 수가 같으면 정답 풀이 시간이 짧은 순서예요.')+'</p><div class="reward-help">'+(window.hsmRewardGuide_?.('Battle')||'랭킹에서 보상 기준을 확인하세요.')+'</div></details><div class="br-result-actions">'+'<div class="br-header-actions">'+btn('소리','audioSettings','br-quiet')+btn('나가기','leave','br-quiet')+'</div>'+rematch+'</div>'+(!room.nextRoom&&room.host!==room.me?'<p class="br-rematch-note">방장이 재대전을 열면 참여할 수 있어요.</p>':'')+(wrong.length?'<details class="br-review"><summary>다시 익힐 단어 <b>'+wrong.length+'</b></summary>'+wrong.map(w=>'<article><strong>'+esc(w.word)+'</strong><span>'+esc(w.meaning)+'</span>'+(w.example?'<p>'+esc(w.example)+'</p><small>'+esc(w.translation)+'</small>':'')+'</article>').join('')+'</details>':'<p class="br-result-perfect">'+(total===0?'출제된 문제가 없어요.':score===total?'모든 단어를 맞혔어요.':'다시 익힐 단어가 없어요.')+'</p>')+'</section></div>';
}
function reactionPicker(open){return '<div class="br-reaction-dock">'+btn(sticker('smile'),'reactionsToggle','br-reaction-toggle','data-hsm-icon-ready="1" aria-label="이모티콘 '+(open?'닫기':'열기')+'" aria-expanded="'+open+'" aria-controls="brReactionPanel"')+'<div id="brReactionPanel" class="br-reactions '+(open?'is-open':'')+'" role="group" aria-label="대전 이모티콘" '+(open?'':'hidden')+'>'+emojis.map((emoji,i)=>btn(reactionArt(emoji),'emoji','br-reaction','data-hsm-icon-ready="1" data-emoji="'+emoji+'" aria-label="'+reactionLabels[i]+'"')).join('')+'</div></div>'}
function chatHtml(){if(room.status==='playing')return reactionPicker(reactionsOpen) ;const playing=room.status==='playing',count=(room.chat||[]).filter(m=>m.id>readMessage&&m.sender!==room.me).length;return '<section class="br-chat '+(chatOpen?'is-open':'')+'"><div class="br-chat-head">'+btn((room.status==='waiting'?'대화 내역':'채팅')+(count?' <b>'+count+'</b>':''),'chatToggle','br-chat-toggle','aria-expanded="'+chatOpen+'"')+btn(soundMuted?'채팅 알림 꺼짐':'채팅 알림 켜짐','sound','br-icon-btn','aria-pressed="'+!soundMuted+'"')+'</div><div class="br-chat-body"><div class="br-chat-log" role="log" aria-live="polite">'+(room.chat||[]).filter(m=>m.kind==='text'&&(!chatMuted||m.sender===room.me)).map(m=>'<div class="br-message '+(m.sender===room.me?'is-mine':'')+'"><small>'+esc(room.members.find(p=>p.id===m.sender)?.name||'친구')+'</small><p>'+esc(m.body)+'</p></div>').join('')+'</div>'+(playing?'<p class="br-chat-notice">대전이 끝나면 다시 대화할 수 있어요.</p>':'<form id="brChatForm"><input id="brChatInput" enterkeyhint="send" maxlength="160" autocomplete="off" placeholder="채팅을 입력하세요" aria-label="채팅 메시지">'+btn('<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>','send','br-primary','aria-label="메시지 보내기" title="보내기"')+'</form>')+'</div></section>';}
function playSound(){if(soundMuted)return;try{const ctx=playSound.ctx||=new(window.AudioContext||window.webkitAudioContext)();const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=700;g.gain.value=.025;o.connect(g);g.connect(ctx.destination);o.start();g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.12);o.stop(ctx.currentTime+.13);}catch(_){}}
function renderChat(saved){if(room?.spectator)return;const mount=$('brChatMount');if(!mount||!room)return;const existingInput=$('brChatInput'),fresh=document.createElement('div');fresh.innerHTML=chatHtml();if(existingInput&&mount.contains(existingInput)&&fresh.querySelector('#brChatInput')){const current=mount.querySelector('.br-chat'),next=fresh.querySelector('.br-chat');current.className=next.className;for(const selector of ['.br-chat-head','.br-chat-log']){const a=current.querySelector(selector),b=next.querySelector(selector);if(a.innerHTML!==b.innerHTML)a.innerHTML=b.innerHTML;}}else if(mount._brHtml!==fresh.innerHTML){endChatKeyboard();mount._brHtml=fresh.innerHTML;mount.replaceChildren(...fresh.childNodes);}if(saved&&$('brChatInput')!==existingInput){const input=$('brChatInput');if(input){input.value=saved.value;if(saved.focus){input.focus({preventScroll:true});input.setSelectionRange(saved.start,saved.end);}}}const log=root.querySelector('.br-chat-log');if(log)log.scrollTop=saved?.scroll??log.scrollHeight;const newMessages=(room.chat||[]).filter(m=>m.id>lastMessage);for(const msg of newMessages){const age=Date.now()+offset-new Date(msg.at).getTime();const duration=msg.kind==='emoji'?2200:6000;if(age>=-2000&&age<duration&&(msg.kind==='emoji'||(msg.kind==='text'&&room.status==='waiting')))bubbleEvents.set(msg.sender,{body:msg.body,kind:msg.kind,until:Date.now()+Math.min(duration,Math.max(0,duration-age))});}if(lastMessage&&!chatMuted&&newMessages.some(m=>m.sender!==room.me))playSound();lastMessage=Math.max(lastMessage,...(room.chat||[]).map(m=>m.id));if(chatOpen||(room.status!=='waiting'&&matchMedia('(min-width:1001px)').matches))readMessage=lastMessage;tickBubbles();}
function saveChat(){const input=$('brChatInput'),log=root?.querySelector('.br-chat-log');return input?{value:input.value,focus:document.activeElement===input,start:input.selectionStart,end:input.selectionEnd,scroll:log&&log.scrollHeight-log.scrollTop-log.clientHeight>40?log.scrollTop:undefined}:null;}
// Only new occupants animate. A room snapshot on entry includes existing players.
let arrivalRoom=null,occupants=new Set();
const entrances=new Map();
function stopEntrances(){
 for(const stop of [...entrances.values()])stop();
}
function resetEntrances(){
 stopEntrances();arrivalRoom=null;occupants.clear();
}
function playEntrance(button,key,delay){
 const festive=key==='event-christmas';
 const truck=key==='achievement-last-survivor';
 if(truck && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 const columns=festive||truck?15:6, frames=truck?75:festive?180:36, size=truck?144:festive?128:160;
 const sheet=new Image();sheet.fetchPriority='low';
 let canvas,frame,timeout,done=false;
 function stop(){
  if(done)return;
  done=true;
  clearTimeout(timeout);
  if(frame)cancelAnimationFrame(frame);
  if(canvas)canvas.width=canvas.height=0;
  button.classList.remove('br-entering');
  entrances.delete(button);
  sheet.onload=sheet.onerror=null;
  sheet.removeAttribute('src');
 }
 entrances.set(button,stop);
 sheet.onerror=stop;
 sheet.onload=async()=>{
  try{
   if(sheet.decode)await sheet.decode();
   if(done||!button.isConnected||!visible()||document.hidden||sheet.naturalWidth!==size*columns||sheet.naturalHeight!==size*(frames/columns))return stop();
   clearTimeout(timeout);
   canvas=button.querySelector('canvas');
   canvas.width=canvas.height=160;

   const ctx=canvas.getContext('2d');
   if(!ctx)return stop();
   const duration=truck?5000:festive?6000:key==='achievement-conqueror'?3000:2400;
   let start,last=-1;
   function draw(now){
    if(done||!visible()||!button.isConnected||document.hidden)return stop();
    start??=now;
    const elapsed=now-start;
    if(elapsed>=duration+170)return stop();
    // Advance by elapsed time. Never queue missed frames on slower devices.
    const i=Math.min(frames-1,Math.floor(elapsed*frames/duration));
    if(i!==last){
     ctx.clearRect(0,0,160,160);
     ctx.drawImage(sheet,i%columns*size,Math.floor(i/columns)*size,size,size,0,0,160,160);
     if(last<0)button.classList.add('br-entering');
     last=i;
    }
    if(elapsed>=duration&&button.classList.contains('br-entering'))button.classList.remove('br-entering');
    frame=requestAnimationFrame(draw);
   }
   frame=requestAnimationFrame(draw);
  }catch{stop();}
 };
 timeout=setTimeout(()=>{
  if(!button.isConnected||document.hidden||!visible())return stop();
  timeout=setTimeout(stop,festive||truck?8000:3000);
  sheet.src='./images/emblems/entrance/'+key+'.webp'+(key==='event-christmas'?'?v=seam278':['achievement-wrong-hunter','achievement-conqueror','achievement-battle-chick','title-slayer'].includes(key)?'?v=matte274':'');
 },delay);
}
function entranceKey(button){return button.querySelector('img')?.getAttribute('src')?.match(/emblems\/([\w-]+)\.(?:webp|png)(?:[?#]|$)/)?.[1];}
function replayEntrance(button){
 if(!button||room?.status!=='waiting')return;
 const key=entranceKey(button);
 if(!key)return;
 entrances.get(button)?.();
 playEntrance(button,key,0);
}
function syncEntrances(){
 if(!room||room.status!=='waiting'){resetEntrances();return;}
 const first=arrivalRoom!==room.id;
 if(first)resetEntrances();
 arrivalRoom=room.id;
 for(const [button,stop] of entrances)if(!button.isConnected)stop();
 const next=new Set();
 let delay=0;
 for(const button of root.querySelectorAll('.br-stage .br-avatar-button')){
  const id=button.dataset.person;
  next.add(id);
  if((first?id!==String(room.me):occupants.has(id))||document.hidden||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)continue;
  button.closest('.br-podium').classList.add('br-arrive');
  const key=entranceKey(button);
  if(!key||navigator.connection?.saveData||/2g|3g/.test(navigator.connection?.effectiveType||'')||!window.requestAnimationFrame)continue;
  playEntrance(button,key,delay);
  delay+=160;
 }
 occupants=next;
}
function updateWaitingStage(){
 const current=root.querySelector('.br-wait-layout');if(!current||room?.status!=='waiting'||current.dataset.roomId!==room.id)return false;
 if(castleMode() || current.querySelector('.cb-board')){
  if(!castleMode() || !current.querySelector('.cb-board'))return false;
  const fresh=document.createElement('div');
  fresh.innerHTML=header()+waiting();
  for(const selector of ['.br-header','.br-section-head','.cb-board','.cb-mode','.br-ready-bar']){
   const old=root.querySelector(selector),next=fresh.querySelector(selector);
   if(old.innerHTML!==next.innerHTML){
    if(selector==='.cb-board'){
     const active=old.querySelector('.cb-me>div'),target=next.querySelector('.cb-me>div');
     if(active&&target&&entrances.has(active)&&entranceKey(active)===entranceKey(target))target.replaceWith(active);
    }
    old.replaceWith(next);
   }
  }

  return true;
 }
 const next=document.createElement('div');next.innerHTML=header()+waiting();
 for(const selector of ['.br-header','.br-section-head','.br-ready-bar']){const old=root.querySelector(selector),fresh=next.querySelector(selector);if(old&&fresh&&old.innerHTML!==fresh.innerHTML)old.innerHTML=fresh.innerHTML;}
 const stage=current.querySelector('.br-stage'),freshStage=next.querySelector('.br-stage');stage.className=freshStage.className;
 const oldSeats=new Map([...stage.children].map(el=>[el.dataset.seat,el]));
 for(const fresh of [...freshStage.children]){const old=oldSeats.get(fresh.dataset.seat);if(old&&old._brVisual===fresh.innerHTML){old.classList.toggle('is-ready',fresh.classList.contains('is-ready'));old.setAttribute('aria-label',fresh.getAttribute('aria-label'));oldSeats.delete(fresh.dataset.seat);}else{fresh._brVisual=fresh.innerHTML;if(old){
 const prior=old.querySelector('.br-avatar-button'),replacement=fresh.querySelector('.br-avatar-button');
 if(prior&&replacement&&prior.dataset.person===replacement.dataset.person&&prior.querySelector('img').src===replacement.querySelector('img').src&&prior.getAttribute('aria-label')===replacement.getAttribute('aria-label'))replacement.replaceWith(prior);
 old.replaceWith(fresh);oldSeats.delete(fresh.dataset.seat);}else stage.appendChild(fresh);}}
 for(const old of oldSeats.values())old.remove();return true;
}
function syncArenaNode(current,next){
 if(current.nodeType!==next.nodeType||current.nodeName!==next.nodeName){current.replaceWith(next);return;}
 if(current.nodeType===3){if(current.data!==next.data)current.data=next.data;return;}
 if(current.nodeType!==1)return;
 if(current.matches('.br-options')&&current.dataset.round!==next.dataset.round){current.replaceWith(next);return;}
 if(current.matches('#brTimer,#brTimeFill,#brCountdown,#brChatMount,.br-bubble,.br-score-pop'))return;
 for(const a of [...current.attributes])if(!next.hasAttribute(a.name))current.removeAttribute(a.name);
 for(const a of [...next.attributes])if(current.getAttribute(a.name)!==a.value)current.setAttribute(a.name,a.value);
 const old=[...current.childNodes].filter(node=>!node.classList?.contains('fest-banner')),fresh=[...next.childNodes];
 for(let i=0;i<Math.max(old.length,fresh.length);i++){if(!fresh[i])old[i].remove();else if(!old[i])current.append(fresh[i]);else syncArenaNode(old[i],fresh[i]);}
}
function updateArena(){
 const current=root.querySelector('.br-game-layout');if(room?.status!=='playing'||!current||current.dataset.room!==room.id)return false;
 const next=document.createElement('div');next.innerHTML=playing();
 const arena=current.querySelector('.br-players');
 const replacement=next.querySelector('.br-players');
 if(castleMode()){
  const frame=JSON.stringify([room.round,room.revealUntil,room.castle,room.preparing,room.members.map(m=>[m.id,m.score,m.online,m.left,room.preparing&&m.loaded])]);
  if(arena.dataset.frame!==frame){
   replacement.dataset.frame=frame;
   if(room.revealUntil && arena.querySelector('.cb-board')?.dataset.volley===replacement.querySelector('.cb-board')?.dataset.volley){
    for(const side of ['blue','red']){
     const sel='.cb-'+side+' .cb-field';
     const old=arena.querySelector(sel);
     if(old)replacement.querySelector(sel)?.replaceWith(old);
    }
   }
   arena.replaceWith(replacement);
  }
 }else syncArenaNode(arena,replacement);
 const card=current.querySelector('.br-question-card');
 card.classList.toggle('is-round-wait',!room.question);
 if(!room.question&&card.querySelector('.br-options')){card.querySelectorAll('[data-br="answer"]').forEach(b=>b.disabled=true);if(!card.querySelector('.br-next-overlay')){const overlay=document.createElement('div');overlay.className='br-next-overlay';overlay.innerHTML='<span>'+preparationLabel()+'</span><strong id="brCountdown">1</strong>';card.append(overlay);}}
 else{const transition=!!card.querySelector('.br-next-overlay');card.querySelector('.br-next-overlay')?.remove();syncArenaNode(card,next.querySelector('.br-question-card'));if(transition&&!matchMedia('(prefers-reduced-motion:reduce)').matches)card.animate([{opacity:.65},{opacity:1}],{duration:160});}
 return true;
}
function showRoundFeedback(){
 for(const el of root.querySelectorAll('[data-player]')){const f=roundFeedback.get(el.dataset.player),pop=el.querySelector('.br-score-pop');
  if(!f){pop.textContent='';delete pop.dataset.event;continue;}
  if(pop.dataset.event===f.key)continue;pop.dataset.event=f.key;pop.textContent=f.text;pop.classList.toggle('is-miss',!f.correct);
  if(!matchMedia('(prefers-reduced-motion:reduce)').matches){
   pop.animate([{opacity:0,transform:'translate(0,5px) scale(.9)'},{opacity:1,transform:'translate(0,-2px) scale(1)',offset:.2},{opacity:1,transform:'translate(0,-5px)',offset:.75},{opacity:0,transform:'translate(0,-11px)'}],{duration:1500,fill:'forwards'});
   if(!f.correct)el.querySelector('.br-mini-character>img').animate([
    {},{translate:'0 3px',rotate:'-7deg',scale:'1.04 .9',filter:'saturate(.38) brightness(.91)',offset:.32},
    {translate:'0 2px',rotate:'-4deg',filter:'saturate(.54)',offset:.68},{}
   ],{duration:720,easing:'ease-in-out'});
   if(f.correct){el.querySelector('.br-mini-character>img').animate([{transform:'translateY(0)'},{transform:'translateY(-8px)',offset:.4},{transform:'translateY(0)'}],{duration:420,easing:'ease-out'});el.querySelector('b').animate([{transform:'scale(1)'},{transform:'scale(1.22)',color:'#25346b',offset:.4},{transform:'scale(1)'}],{duration:400});}
  }
 }
}
function animateTimer(){animationFrame=0;if(!visible()||room?.status!=='playing'||document.hidden)return;tickClock();animationFrame=requestAnimationFrame(animateTimer);}
function ensureAnimation(){if(visible()&&room?.status==='playing'&&!document.hidden&&!animationFrame)animationFrame=requestAnimationFrame(animateTimer);}
// Reposition once per question, never on answer taps or ordinary room polling.
function fitChoices(resized=false){
 if(!visible()||room?.status!=='playing'||room.spectator||!room.question||modal?.isConnected)return;
 const options=root.querySelector('.br-options');
 if(!options||(!resized&&options._fittedRound===room.round))return;
 const box=options.getBoundingClientRect();
 if(!box.height)return;
 options._fittedRound=room.round;
 const card=options.closest('.br-question-card').getBoundingClientRect();
 const nav=$('hsmMobileNav')?.getBoundingClientRect();
 const viewHeight=window.visualViewport?.height||innerHeight;
 const safeBottom=(nav?.height&&nav.top>viewHeight/2?Math.min(viewHeight,nav.top):viewHeight)-12;
 const top=window.hsmPageScrollY_?.()??window.scrollY;
 const desired=Math.max(0,Math.min(box.bottom+top-safeBottom,card.top+top-4));
 if(Math.abs(top-desired)>1)window.scrollTo({top:Math.ceil(desired),behavior:'instant'});
}
window.addEventListener('resize',()=>fitChoices(true));
function render(){if(!visible())return;syncBudget();if(room?.spectator&&!isRaid(room)){renderSpectator();return;}if(room?.status!=='waiting')endChatKeyboard();const chat=saveChat();const sig=JSON.stringify(room?{...room,serverNow:null,chat:null}: {lobby,filter});if(sig!==signature){signature=sig;if(!updateArena()&&!updateWaitingStage()){
 root.dataset.view=room?.status||'lobby';root.innerHTML=header()+(room?(room.status==='waiting'?waiting():room.status==='playing'?playing():room.status==='finished'?results():closedRoom()):lobbyHtml())+(room&&room.status!=='closed'?'<div class="br-connection" id="brConnection">실시간 연결</div>':'');
 const waitingLayout=root.querySelector('.br-wait-layout');if(waitingLayout)waitingLayout.dataset.roomId=room.id;
 root.querySelectorAll('.br-podium').forEach(el=>{el._brVisual=el.innerHTML;});
 }syncEntrances();
 if(room?.status==='finished')polishRewards();
 else {rewardObserver?.disconnect();rewardObserver=null;}
 if(castleMode()){
   const end=root.querySelector('.cb-outcome');
   if(end){
    if(lastCeremony===room.id)end.classList.add('cb-settled');
    lastCeremony=room.id;
   }else if(room.status==='playing')lastCeremony=null;
   drawSiege();
  }else if(room)festivalScene();}if(room)renderChat(chat);showRoundFeedback();tick();fitChoices();ensureAnimation();}

function tickBubbles(){if(!room)return;root.querySelectorAll('[data-bubble]').forEach(el=>{const item=bubbleEvents.get(el.dataset.bubble),msg=!chatMuted&&item&&item.until+300>Date.now()?item:null;const text=msg?.body||'';if(el.dataset.body!==text){el.dataset.body=text;el.replaceChildren();const copy=document.createElement('span');if(msg?.kind==='emoji'&&emojis.includes(text)){copy.innerHTML=reactionArt(text);el.setAttribute('aria-label',reactionLabels[emojis.indexOf(text)]);}else{copy.textContent=text;el.removeAttribute('aria-label');}el.appendChild(copy);}el.classList.toggle('is-text',msg?.kind==='text');el.classList.toggle('is-showing',!!msg&&msg.until>Date.now());});}
function tick(){if(raidDialog||room?.spectator)return;window.HSMBattleAudio?.update(room,!!visible(),siegeType,festivalRuns.get(room?.me)||0,festivalFast.has(room?.me));tickBubbles();tickClock();}
function tickClock(){updateRecovery();if(!visible()||room?.status!=='playing')return;
 if(room.preparing){const c=$('brCountdown'),t=$('brTimer');if(c)c.textContent='· · ·';if(t)t.textContent='준비 중';const label=root.querySelector('.br-next-overlay>span,.br-countdown>span');if(label&&label.textContent!==preparationLabel())label.textContent=preparationLabel();const fill=$('brTimeFill');if(fill)fill.style.transform='scaleX(1)';return;}
 const now=Date.now()+offset,start=new Date(room.roundAt).getTime(),remaining=Math.max(0,(new Date(room.deadline)-now)/1000),count=$('brCountdown'),timer=$('brTimer');
 if(room.syncEnabled&&!room.question&&room.preparedQuestion&&room.roundAt&&now>=start){room.question=room.preparedQuestion;signature='';render();return;}
 const label=root.querySelector('.br-next-overlay>span,.br-countdown>span');if(label&&label.textContent!==preparationLabel())label.textContent=preparationLabel();
 const setText=(el,text)=>{if(el&&el.textContent!==text)el.textContent=text;};
 const numeral=now<start?String(Math.max(1,Math.ceil((start-now)/1000))):'곧 시작';
 if(count&&count.textContent!==numeral&&/^\d$/.test(numeral)&&!matchMedia('(prefers-reduced-motion:reduce)').matches)
  count.animate?.([{scale:'.75',opacity:.3},{scale:'1.12',offset:.48},{scale:'1'}],{duration:340,easing:'ease-out'});
 setText(count,numeral);
 setText(timer,room.finalizing?'결과 정리':room.revealUntil?'정답 확인':now<start?'준비':Math.ceil(remaining)+'초');
 const key=room.id+':'+room.round+':'+room.deadline;if(key!==timerKey){timerKey=key;timerFraction=1;}
 const fraction=room.revealUntil?0:Math.min(1,remaining/room.settings.seconds);timerFraction=Math.min(timerFraction,fraction);
 const tone=room.revealUntil||now<start?'calm':fraction<=.25?'low':fraction<=.5?'mid':'calm';
 if(timer&&timer.dataset.tone!==tone)timer.dataset.tone=tone;
 const fill=$('brTimeFill');if(fill){if(fill.dataset.tone!==tone)fill.dataset.tone=tone;fill.style.transform='scaleX('+timerFraction+')';}
 const boundary=room.revealUntil||(!room.question?room.roundAt:room.deadline),phaseKey=room.id+':'+room.round+':'+boundary;
 if(now>=new Date(boundary).getTime()&&phaseRefreshKey!==phaseKey&&!busy&&!polling){phaseRefreshKey=phaseKey;refresh(true);}
 if(now>=new Date(room.deadline).getTime())root.querySelectorAll('[data-br="answer"]:not(:disabled)').forEach(b=>b.disabled=true);
}

function closeModal(){if(!modal)return;modal.remove();modal=null;document.body.style.overflow=closeModal.previous||'';if(closeModal.back?.isConnected&&closeModal.back.id!=='brChatInput')closeModal.back.focus?.({preventScroll:true});}
function sheet(title,body){closeModal();/* Release the keyboard lock before taking the sheet's scroll snapshot. */$('brChatInput')?.blur();endChatKeyboard();closeModal.previous=document.body.style.overflow;closeModal.back=document.activeElement;document.body.style.overflow='hidden';modal=document.createElement('div');modal.className='br-overlay';modal.innerHTML='<section class="br-sheet" role="dialog" aria-modal="true" aria-labelledby="brSheetTitle" tabindex="-1"><header><h2 id="brSheetTitle">'+esc(title)+'</h2>'+btn('×','dismiss','br-close','aria-label="닫기"')+'</header>'+body+'</section>';document.body.appendChild(modal);modal.addEventListener('click',e=>{if(e.target===modal)closeModal();else handle(e);});modal.addEventListener('keydown',e=>{if(e.key==='Escape'&&!busy)closeModal();if(e.key==='Tab'){const items=[...modal.querySelectorAll('button:not(:disabled),input,select')].filter(x=>x.getClientRects().length),first=items[0],last=items.at(-1);if(e.shiftKey&&(document.activeElement===first||document.activeElement===modal.firstChild)){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}});modal.firstChild.focus();}
function polishCreateForm(){
 const form=$('brCreateForm');form.closest('.br-sheet').classList.add('br-create-sheet');
 const clean=t=>t.replace(/DB$/i,'');
 function enhance(id,fold){
  const select=$(id);if(!select)return;
  const label=select.parentElement,field=document.createElement('div');field.className='br-choice-field';
  const caption=document.createElement('span');caption.className='br-field-caption';caption.id=id+'Label';caption.textContent=label.firstChild.textContent;
  label.replaceWith(field);field.append(caption,select);select.hidden=true;select.tabIndex=-1;
  const panel=document.createElement(fold?'details':'div');panel.className='br-choice-panel'+(fold?' is-folded':'');field.append(panel);
  let summary;if(fold){summary=document.createElement('summary');panel.append(summary);panel.addEventListener('toggle',()=>{if(panel.open)form.querySelectorAll('details').forEach(other=>{if(other!==panel)other.open=false;});});}
  const choices=document.createElement('div');choices.className='br-choice-buttons '+(id==='brCapacity'?'is-capacity':id==='brSource'?'is-source':id==='brStart'||id==='brEnd'?'is-days':'');choices.setAttribute('role','group');choices.setAttribute('aria-labelledby',caption.id);panel.append(choices);
  const draw=()=>{choices.replaceChildren();for(const opt of select.options){if(id==='brCapacity'&&($('brGame').value==='zombie'?+opt.value>4:$('brGame').value!=='dragon'&&+opt.value===1))continue;const b=document.createElement('button');b.type='button';b.disabled=opt.disabled;b.textContent=clean(opt.textContent)+(id==='brCount'&&$('brGame').value!=='zombie'?'문제':'');b.className='br-choice'+(opt.selected?' is-selected':'');b.setAttribute('aria-pressed',String(opt.selected));b.onclick=()=>{select.value=opt.value;select.dispatchEvent(new Event('change',{bubbles:true}));draw();if(fold){panel.open=false;summary.focus();}};choices.append(b);}if(summary)summary.textContent=clean(select.selectedOptions[0]?.textContent||'선택');};
  if(id==='brStart'||id==='brEnd'){
   summary.setAttribute('aria-haspopup','dialog');
   summary.addEventListener('click',e=>{e.preventDefault();
    const dialog=document.createElement('dialog');dialog.className='br-day-dialog';dialog.setAttribute('aria-label',caption.textContent+' 선택');
    const head=document.createElement('header'),title=document.createElement('h2'),close=document.createElement('button');title.textContent=caption.textContent+' 선택';close.type='button';close.className='br-day-close';close.textContent='×';close.setAttribute('aria-label','닫기');head.append(title,close);dialog.append(head);
    const grid=document.createElement('div');grid.className='br-day-grid';dialog.append(grid);
    for(const opt of select.options){const b=document.createElement('button');b.type='button';b.textContent=opt.textContent;b.className=opt.selected?'is-selected':'';b.setAttribute('aria-pressed',String(opt.selected));b.onclick=()=>{select.value=opt.value;select.dispatchEvent(new Event('change',{bubbles:true}));dialog.close();};grid.append(b);}
    close.onclick=()=>dialog.close();dialog.addEventListener('click',event=>{event.stopPropagation();if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
    dialog.addEventListener('keydown',event=>event.stopPropagation());dialog.addEventListener('close',()=>{dialog.remove();summary.focus({preventScroll:true});});
    modal.append(dialog);dialog.showModal();grid.querySelector('.is-selected')?.focus({preventScroll:true});
   });
  }
  select.addEventListener('change',draw);select._drawChoices=draw;draw();
 }
 for(const id of ['brGame','brLevel','brTeamMode','brCapacity','brCount','brMode','brSeconds'])enhance(id,false);
 const toggleTeams=()=>{$('brLevel').parentElement.hidden=!['zombie','dragon'].includes($('brGame').value);$('brTeamMode').parentElement.hidden=$('brGame').value!=='castle';};
 $('brGame').addEventListener('change',toggleTeams);toggleTeams();
 for(const id of ['brSource','brStart','brEnd'])enhance(id,true);
 $('brSource').addEventListener('change',()=>{for(const id of ['brStart','brEnd'])$(id)._drawChoices();});
 for(const id of ['brStart','brEnd'])$(id).addEventListener('change',()=>{if(Number($('brStart').value)>Number($('brEnd').value)){const other=$(id==='brStart'?'brEnd':'brStart');other.value=$(id).value;other._drawChoices();}});
 form.querySelector('.br-form-note').textContent='2명 이상 준비하면 대전을 시작할 수 있어요.';
 form.querySelector('[data-br="save"]').textContent='대전방 만들기';
}
async function createForm(editing=null){
 const rematch=editing?.status==='finished';
 catalog=await api('Catalog');
 const heading=editing?(rematch?'조건 변경 후 다시하기':'방 설정'):'새 대전방 만들기';
 sheet(heading,'<form id="brCreateForm" autocomplete="off"><label>대전 방식<select id="brGame"><option value="solo">개인전</option><option value="castle">캐슬 배틀</option><option value="dragon">레이드</option><option value="zombie">좀비</option></select></label><label>난이도<select id="brLevel">'+levels.map((v,i)=>'<option value="'+i+'">'+v+'</option>').join('')+'</select></label><label>팀 배정 방식<select id="brTeamMode"><option value="host">방장 지정</option><option value="free">자유 팀 선택</option><option value="random">랜덤 배정</option></select></label><label>방 이름<input id="brTitle" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="40" required placeholder="같이 단어 한 판 할까요?"></label><div class="br-form-row"><label>최대 인원<select id="brCapacity">'+[1,2,3,4,5,6,7,8].map(n=>'<option value="'+n+'" '+(n===8?'selected':'')+'>'+n+'명</option>').join('')+'</select></label><label>문제 수<select id="brCount">'+[10,20,30].map(n=>'<option>'+n+'</option>').join('')+'</select></label></div><label>단어장<select id="brSource">'+catalog.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.title)+'</option>').join('')+'</select></label><div id="brRaidRange" hidden aria-live="polite" style="color:#294581;font-weight:700;font-size:14px"></div><div class="br-form-row" id="brDays"><label>시작 Day<select id="brStart"></select></label><label>마지막 Day<select id="brEnd"></select></label></div><div class="br-form-row"><label>문제 유형<select id="brMode">'+Object.entries(modes).map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select></label><label>문제당 시간<select id="brSeconds">'+[10,15,20].map(n=>'<option value="'+n+'">'+n+'초</option>').join('')+'</select></label></div><label>비밀번호 <small>선택 · 비워 두면 공개방</small><input id="brPassword" type="password" maxlength="32" autocomplete="new-password" placeholder="친구끼리만 모이고 싶을 때"></label><p class="br-form-note">정원만큼 단상이 생겨요. 2명 이상 준비되면 시작할 수 있어요.</p>'+btn('방 만들고 친구 기다리기','save','br-primary','type="submit"')+'</form>');const sync=()=>{const source=catalog.find(s=>s.id===$('brSource').value),days=source?.days||[1];$('brDays').hidden=source?.kind==='school';for(const id of ['brStart','brEnd'])$(id).innerHTML=days.map(d=>'<option value="'+d+'">Day '+d+'</option>').join('');};$('brSource').onchange=sync;
 if(editing){
   const form=$('brCreateForm');
   form.dataset.roomId=editing.id;
   form.dataset.action=rematch?'EditRematch':'Edit';
   $('brTitle').value=editing.title;
   const minimum=editing.members.filter(m=>!m.left).length;
   for(const option of $('brCapacity').options)option.disabled=Number(option.value)<minimum;
   $('brCapacity').value=editing.capacity;
   const settings=editing.settings;
   $('brGame').value=settings.game||'solo';$('brTeamMode').value=settings.teamMode||'host';
   $('brSource').value=settings.source;
   sync();
   $('brStart').value=settings.start;
   $('brEnd').value=settings.end;
   $('brMode').value=settings.mode;
   $('brCount').value=settings.count;
   $('brSeconds').value=settings.seconds;
   const password=$('brPassword');
   password.placeholder=editing.locked?'비워 두면 기존 비밀번호 유지':'비워 두면 공개방';
   password.parentElement.querySelector('small').textContent=editing.locked?'변경할 때만 입력':'선택';
   if(editing.locked){
     password.parentElement.insertAdjacentHTML('afterend','<label class="br-unlock"><input type="checkbox" id="brClearPassword">비밀번호 해제 · 공개방으로 변경</label>');
     $('brClearPassword').onchange=e=>{password.disabled=e.target.checked;};
   }
 }else {sync();$('brGame').value=selectedGame==='all'?'solo':selectedGame;}
 $('brLevel').value=String(editing?.settings.level??1);
 if(editing)for(const opt of $('brGame').options)opt.disabled=isRaid(editing)?opt.value!==editing.settings.game:['zombie','dragon'].includes(opt.value);
 polishCreateForm();
 if(editing){
   const form=$('brCreateForm');
   form.querySelector('.br-form-note').textContent=rematch?'친구들은 결과 화면에서 다음 대기실로 입장할 수 있어요.':'출제 조건을 바꾸면 모두 다시 준비해야 해요.';
   form.querySelector('[data-br="save"]').textContent=rematch?'다음 대기실 열기':'설정 저장';
 }
 const mode=$('brGame'),count=$('brCount'),cap=$('brCapacity'),form=$('brCreateForm'),note=form.querySelector('.br-form-note'),normalNote=note.textContent
 let initial=true,prior='normal',manualRange=null
 function updateZombie(){
  const z=mode.value==='zombie',book=catalog.find(x=>x.id===$('brSource').value)
  const kind=z?'zombie':mode.value==='dragon'?'dragon':'normal'
  if(kind!==prior){
   count.replaceChildren(...(z?[3,5,7,0]:kind==='dragon'?[0]:[10,20,30]).map(v=>new Option(kind==='dragon'?'토벌전':z&&!v?'∞ 무한':v,v)))
   const desired=initial&&editing?editing.settings.count:+count.value
   count.value=Array.from(count.options).some(o=>+o.value===desired)?desired:z?5:kind==='dragon'?0:10
   count.parentElement.hidden=kind==='dragon'
   $('brCountLabel').textContent=z?'웨이브 수':'문제 수'
   const minSize=Math.max(kind==='normal'?2:1,editing?.members.filter(m=>!m.left).length||0)
   for(const o of cap.options)o.disabled=(z&&+o.value>4)||+o.value<minSize
   if(+cap.value<minSize)cap.value=String(minSize)
   if(z&&+cap.value>4)cap.value='4'
   cap.parentElement.classList.toggle('br-dragon-cap',kind==='dragon')
   cap._drawChoices();count._drawChoices()
   $('brSeconds').parentElement.hidden=z
   prior=kind
  }
  initial=false
  const days=book?.days||[],all=z&&count.value==='0'
  const fullRaid=kind==='dragon'&&+$('brLevel').value>=2
  const label=$('brRaidRange'),start=$('brStart'),end=$('brEnd')
  $('brDays').hidden=all||fullRaid||book?.kind==='school'
  label.hidden=!fullRaid
  if(fullRaid&&book&&days.length){
   if(manualRange?.id!==book.id)manualRange={id:book.id,start:start.value,end:end.value}
   start.value=days[0];end.value=days.at(-1)
   label.textContent='선택한 단어장 전 범위 고정'+(book.kind==='school'?'':' · Day '+days[0]+'–'+days.at(-1))
  }else if(manualRange){
   if(manualRange.id===book?.id){
    start.value=manualRange.start;end.value=manualRange.end
    start._drawChoices();end._drawChoices()
   }
   manualRange=null
  }
  note.textContent=normalNote
  let help=form.querySelector('.br-guide')
  if(!help){help=document.createElement('details');help.className='br-guide reward-help';note.after(help)}
  const key=kind==='dragon'?'Dragon':z?'Zombie':'Battle'
  if(help.dataset.key!==key){
   help.dataset.key=key;help.open=false
   help.innerHTML='<summary>보상 기준 보기</summary>'+(window.hsmRewardGuide_?.(key)||'랭킹에서 보상 기준을 확인하세요.')+(key==='Battle'?'':'<p>게임 4종 합산 하루 400 XP·30P까지 받아요.</p>')
  }
  if(kind==='dragon'){
   const lv=+$('brLevel').value
   const solo=cap.value==='1'
   const rule=solo?'1인 도전 · 정답 하나로 방어해요. 합동 필살기는 없어요.':lv>=2?'강공격은 전원이 맞혀야 막아요.':'강공격은 참가자의 3분의 2 이상이 맞혀야 막아요.'
   note.textContent=rule+' 문제 수 제한 없이 진행해요. 승리하고 정답률 60% 이상이면 '+(solo?'':'기본 ')+[45,75,120,180][lv]+' XP · '+[4,7,11,16][lv]+' P'+(solo?'를 받아요.':'의 70~130%를 개인 피해량에 따라 받아요.')
  }
  if(!z)return
  let a=$('brStart'),b=$('brEnd')
  if(all){a.value=days[0];b.value=days.at(-1);form.dataset.wasFull='1'}
  else if(form.dataset.wasFull==='1'&&days.length>=5){a.value=days[0];b.value=days[4];delete form.dataset.wasFull}
  else if(days.length>=5){
   const i=Math.max(0,Math.min(days.length-5,days.indexOf(+a.value)))
   a.value=days[i];if(days.indexOf(+b.value)<i+4)b.value=days[i+4]
  }
  a._drawChoices();b._drawChoices()
  
  note.textContent=all?'무한 생존 · 이 단어장 전체 고정 ('+days.length+'일치) · 소진 후 오답 우선':days.length<5?'5일치 이상인 단어장을 선택해주세요.':'최소 5일치 · 정답 즉시 다음 문제 · 오답은 '+(cap.value==='1'?1:2)+'초 재정비'
  if(cap.value==='1')note.textContent='1인 도전 · '+note.textContent
  if(all||days.length>=5){
   const tier=Number($('brLevel').value)
   note.textContent+=' · 독안개 최대 '+[8,16,20,24][tier]+'%'
   if(all||+count.value>=4)note.textContent+=' · 자폭 '+[10,15,18,22][tier]+'%'
   if(all||+count.value>=5)note.textContent+=' · 근접 소환 '+[1.8,1.2,1,.8][tier]+'초'
  }
 }
 for(const el of [mode,cap,count,$('brLevel'),$('brSource'),$('brStart'),$('brEnd')])el.addEventListener('change',updateZombie)
 updateZombie()
 $('brCreateForm').onsubmit=e=>{e.preventDefault();if(!busy)$('brCreateForm').querySelector('[data-br="save"]').click();};}
async function join(id,password){accept(await api('Join',{id,password}));epoch++;closeModal();window.scrollTo(0,0);}
async function leave(){if(room?.spectator){
 const raid=isRaid(room),id=room.id,req=api('Unwatch',{id});room=null;epoch++;signature='';lastPoll=0;lobby=null;render();
 try{await req;}catch{toast(raid?'연결이 끊기면 약 35초 후 관전석이 정리돼요.':'연결이 끊기면 20초 후 관전석이 비워져요.');}
 lobby=await api('Lobby');render();return true;
}if(live()&&!await HSMDialog.confirm({title:'대전방을 나갈까요?',message:room.status==='playing'?'진행 중에 나가면 이번 대전의 보상을 받을 수 없어요.':'방장이 나가면 남은 친구에게 방장이 넘어가요.',action:'나가기',cancel:'계속하기'}))return false;if(room&&live()){try{await api('Leave',{id:room.id});}catch(e){if(!/참가한 방|이미 나간|없어졌/.test(e.message))throw e;}}room=null;resetEntrances();window.HSMBattleAudio?.update(null,false);epoch++;signature='';lobby=await api('Lobby');render();return true;}
async function sendChat(kind,body){if(chatBusy||!body.trim()||!room)return;const id=room.id,version=epoch;chatBusy=true;try{const data=await api('Chat',{id,kind,body});if(version!==epoch||room?.id!==id)return;if(kind==='text'&&$('brChatInput')?.value===body)$('brChatInput').value='';accept(data);}catch(e){toast(e.message);}finally{chatBusy=false;}}
let sendPress=null,ignoreSendClickUntil=0;
function sendFromComposer(){const input=$('brChatInput');if(!input)return;if(chatKeyboard)input.focus({preventScroll:true});return sendChat('text',input.value);}
function startSendPress(e){const button=e.target.closest('[data-br="send"]');if(!button||!chatKeyboard||e.isPrimary===false||e.button>0)return;e.preventDefault();sendPress={id:e.pointerId,x:e.clientX,y:e.clientY,button};}
function finishSendPress(e){const press=sendPress;if(!press||press.id!==e.pointerId)return;sendPress=null;if(e.target.closest('[data-br="send"]')!==press.button||Math.hypot(e.clientX-press.x,e.clientY-press.y)>14)return;e.preventDefault();ignoreSendClickUntil=Date.now()+800;sendFromComposer();}
function audioSettings(){const p=window.HSMBattleAudio?.settings()||{};sheet('대전 소리','<div class="br-audio-settings">'+btn('배경음악 <strong>'+(p.bgm?'켜짐':'꺼짐')+'</strong>','bgm','', 'aria-pressed="'+!!p.bgm+'"')+btn('효과음 <strong>'+(p.sfx?'켜짐':'꺼짐')+'</strong>','sfx','', 'aria-pressed="'+!!p.sfx+'"')+'<p>이 기기에 설정이 저장돼요.</p><details><summary>음원 정보</summary><p>Fluffing a Duck — Kevin MacLeod (<a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100768" target="_blank" rel="noopener">incompetech.com</a>)<br><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · MP3 압축 변환<br>Correct answer tone · Click error — <a href="https://mixkit.co/license/#sfxFree" target="_blank" rel="noopener">Mixkit</a></p></details></div>');}
function canManage(){return room&&!room.spectator&&room.host===room.me&&['waiting','playing'].includes(room.status);}
function watchButton(){return btn('관전 '+Number(room.watchCount||0)+'/3','watchers','br-quiet br-watch-list','aria-label="관전자 관리"');}
function kickTarget(kind,id){
 if(!canManage()||id===room.me)return;
 if(kind==='watcher')return room.watchers?.find(w=>w.id===id);
 const m=room.members.find(p=>p.id===id&&!p.left);
 if(m&&room.status==='waiting'&&room.visits?.[id])return {...m,visit:room.visits[id]};
}
function kickButton(kind,p){
 return btn('강퇴','askKick','br-kick','data-kind="'+kind+'" data-target="'+esc(p.id)+'" data-visit="'+esc(p.visit)+'"');
}
function watcherList(){
 sheet('관전자 · '+room.watchers.length+'/3',room.watchers.map(p=>'<div class="br-watch-row"><strong>'+esc(p.name)+'</strong>'+kickButton('watcher',p)+'</div>').join('')||'<p>현재 관전자가 없어요.</p>');
}
async function handle(e){const el=e.target.closest('[data-br]');if(!el)return;e.preventDefault();const act=el.dataset.br;window.HSMBattleAudio?.unlock();if(act==='game'){selectedGame=el.dataset.game;prepareBattle(selectedGame);signature='';render();return;}if(act==='audioSettings'){audioSettings();return;}if(act==='bgm'||act==='sfx'){window.HSMBattleAudio?.toggle(act);audioSettings();return;}if(act==='replay'){replayEntrance(el.closest('.cb-knight>div'));return;}
 if(act==='watchers'&&canManage()&&room.watchers){watcherList();return;}
 if(act==='askKick'){
  const {kind,target,visit}=el.dataset,p=kickTarget(kind,target);
  if(!p||p.visit!==visit){closeModal();toast('목록이 바뀌었어요. 다시 확인해주세요.');return;}
  sheet('강퇴할까요?', '<p><strong>'+esc(p.name)+'</strong>님을 '+(kind==='watcher'?'관전석':'대기실')+'에서 내보냅니다. 다시 입장할 수 있어요.</p><div class="br-watch-row">'+btn('취소','dismiss','br-quiet')+btn('강퇴하기','kick','br-kick','data-room="'+esc(room.id)+'" data-kind="'+kind+'" data-target="'+esc(target)+'" data-visit="'+esc(visit)+'"')+'</div>');return;
 }
 if(act==='friendMotion'){replayEntrance(el);return;}if(act==='person'){if(room?.status==='waiting'&&el.matches('.br-avatar-button')){replayEntrance(el);return;}const p=room?.members.find(m=>m.id===el.dataset.person);if(p)sheet(p.name,'<div class="br-person-detail">'+art(p)+'<strong>Lv.'+p.level+'</strong><p>'+esc(p.title)+'</p></div>'+(kickTarget('member',p.id)?kickButton('member',kickTarget('member',p.id)):''));return;}if(act==='send'){if(e.detail>0&&Date.now()<ignoreSendClickUntil)return;await sendFromComposer();return;}if(act==='reactionsToggle'){reactionsOpen=!reactionsOpen;renderChat(saveChat());return;}if(act==='emoji'){if(Date.now()-lastReactionAt<3000)return;const selectedEmoji=el.dataset.emoji;reactionsOpen=false;renderChat(saveChat());root.querySelector('[data-br="reactionsToggle"]')?.focus({preventScroll:true});lastReactionAt=Date.now();bubbleEvents.set(room.me,{body:selectedEmoji,kind:'emoji',until:Date.now()+2200});tickBubbles();await sendChat('emoji',selectedEmoji);return;}if(act==='chatToggle'){chatOpen=!chatOpen;readMessage=lastMessage;renderChat(saveChat());return;}if(act==='mute'){chatMuted=!chatMuted;renderChat(saveChat());return;}if(act==='sound'){soundMuted=!soundMuted;playSound();renderChat(saveChat());return;}if(act==='filter'){filter=el.dataset.filter;signature='';render();return;}if(busy)return;if(act==='dismiss'){closeModal();return;}busy=true;el.disabled=true;epoch++;try{
 if(act==='kick'){
  const {kind,target,visit,room:id}=el.dataset;
  closeModal();
  if(room?.id!==id||kickTarget(kind,target)?.visit!==visit)throw Error('목록이 바뀌었어요. 다시 확인해주세요.');
  const version=epoch,data=await api('Kick',{id,target,kind,visit});
  if(version===epoch&&room?.id===id){accept(data);toast('강퇴했습니다.');}
 }else if(act==='watch'){
 const r=lobby.rooms.find(r=>r.id===el.dataset.id);
 if(r.locked&&!r.watching)sheet('비밀방 관전','<p>'+esc(r.title)+'</p><label>방 비밀번호<input type="password" id="brWatchPassword" maxlength="32" autocomplete="off"></label>'+btn('관전하기','watchPassword','br-primary','data-id="'+esc(r.id)+'"'));
 else await watch(r.id);
 }else if(act==='watchPassword')await watch(el.dataset.id,$('brWatchPassword').value);
 else if(act==='side'||act==='reshuffle')accept(await api(act==='side'?'Side':'Shuffle',{id:room.id,side:el.dataset.side}));
 else if(act==='teams')teamSheet();
 else if(act==='saveTeams'){
  accept(await api('Teams',{id:room.id,teams:$('cbChoices').teams}));
  closeModal();
 }else if(act==='create')await createForm();
 else if(act==='edit'||act==='editRematch')await createForm(room);
 else if(act==='save'){const form=$('brCreateForm');if(!form.reportValidity())return;const action=form.dataset.action||'Create';
 if(form.dataset.roomId && (room?.id!==form.dataset.roomId || room.host!==room.me))throw Error('방장만 변경할 수 있어요.');
 accept(await api(action,{game:$('brGame').value,level:Number($('brLevel').value),teamMode:$('brTeamMode').value,id:form.dataset.roomId,clearPassword:!!$('brClearPassword')?.checked,title:$('brTitle').value,capacity:Number($('brCapacity').value),source:$('brSource').value,start:Number($('brStart').value),end:Number($('brEnd').value),count:Number($('brCount').value),seconds:Number($('brSeconds').value),mode:$('brMode').value,password:$('brPassword').disabled?'':$('brPassword').value}));closeModal();if(action==='Edit')toast('방 설정을 저장했어요.');window.scrollTo(0,0);}
 else if(act==='join'){const r=lobby.rooms.find(r=>r.id===el.dataset.id);if(r.locked&&!r.joined)sheet('비밀방 입장','<p>'+esc(r.title)+'</p><label>방 비밀번호<input id="brJoinPassword" type="password" maxlength="32" autocomplete="off"></label>'+btn('입장하기','passwordJoin','br-primary','data-id="'+esc(r.id)+'"'));else await join(r.id);}
 else if(act==='passwordJoin')await join(el.dataset.id,$('brJoinPassword').value);
 else if(act==='ready')accept(await api('Ready',{id:room.id,expectedSettings:room.settings,ready:!room.members.find(m=>m.id===room.me)?.ready}));
 else if(act==='continueSolo'||act==='endSolo')accept(await api(act==='continueSolo'?'ContinueSolo':'EndSolo',{id:room.id}));
 else if(act==='start')accept(await api('Start',{id:room.id}));
 else if(act==='answer'){el.classList.add('is-selected');const note=root.querySelector('.br-answer-note');if(note)note.textContent='답변을 보내고 있어요';root.querySelectorAll('[data-br="answer"]').forEach(b=>b.disabled=true);accept(await api('Answer',{id:room.id,round:room.round,choice:el.dataset.choice}));}
 else if(act==='rematch'){accept(await api('Rematch',{id:room.id}));window.scrollTo(0,0);}
 else if(act==='next')await join(room.nextRoom);
 else if(act==='leave')await leave();
 else if(act==='close'){root.classList.add('hidden');window.showMyPage();}
 }catch(err){toast(err.name==='AbortError'?'연결이 늦어지고 있어요. 잠시 후 다시 시도해주세요.':err.message);signature='';render();}finally{busy=false;if(el.isConnected&&act!=='answer')el.disabled=false;lastPoll=0;}}
// Keep the focused input alive and dock it to the visual viewport while typing.
let chatKeyboard=null;
function holdChatBackground(){if(!chatKeyboard)return;if(chatKeyboard.iosScroll){if(document.body.scrollTop!==chatKeyboard.bodyTop)document.body.scrollTop=chatKeyboard.bodyTop;window.hsmResetChatViewportPan_?.();}}
function focusChatWithoutPan(e){const input=e.target;if(document.activeElement===input){beginChatKeyboard();return;}if(!matchMedia('(pointer:coarse)').matches)return;e.preventDefault();beginChatKeyboard();if(!chatKeyboard)return;const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);if(ios){chatKeyboard.input=input;chatKeyboard.inputOpacity=input.style.opacity;input.style.opacity='0';}input.focus({preventScroll:true});holdChatBackground();if(ios){const state=chatKeyboard;state.focusTimer=setTimeout(()=>{input.style.opacity=state.inputOpacity;if(chatKeyboard===state)holdChatBackground();},120);}}

function positionChatKeyboard(){if(!chatKeyboard)return;holdChatBackground();const form=$('brChatForm');if(!form)return;const vv=window.visualViewport;const height=vv?.height||window.innerHeight,top=vv?.offsetTop||0;if(height<chatKeyboard.viewportHeight-100)chatKeyboard.keyboardSeen=true;else if(chatKeyboard.keyboardSeen&&height>=chatKeyboard.viewportHeight-60){$('brChatInput')?.blur();endChatKeyboard();return;}form.style.setProperty('--br-composer-top',Math.max(top+8,top+height-form.getBoundingClientRect().height-8)+'px');}
function beginChatKeyboard(){if(modal||chatKeyboard||!matchMedia('(pointer:coarse)').matches||!$('brChatForm'))return;const body=document.body,html=document.documentElement,form=$('brChatForm'),rect=form.getBoundingClientRect(),iosScroll=html.classList.contains('hsm-ios-body-scroll');
 chatKeyboard={viewportHeight:window.visualViewport?.height||window.innerHeight,keyboardSeen:false,bodyStyle:body.getAttribute('style'),htmlOverflow:html.style.overflow,bodyTop:body.scrollTop,x:window.scrollX,y:window.scrollY,iosScroll,form,formHeight:form.style.height,parent:form.parentElement,parentMin:form.parentElement.style.minHeight};
 chatKeyboard.parent.style.minHeight=chatKeyboard.parent.getBoundingClientRect().height+'px';
 form.style.setProperty('--br-composer-top',rect.top+'px');form.style.setProperty('--br-composer-left',Math.max(8,rect.left)+'px');form.style.setProperty('--br-composer-width',Math.min(rect.width,window.innerWidth-16)+'px');
 html.classList.add('br-chat-keyboard');html.style.overflow='hidden';body.style.overflow='hidden';if(!iosScroll){body.style.position='fixed';body.style.top=-chatKeyboard.y+'px';body.style.left=-chatKeyboard.x+'px';body.style.width='100%';}
 window.visualViewport?.addEventListener('resize',positionChatKeyboard);window.visualViewport?.addEventListener('scroll',positionChatKeyboard);window.addEventListener('resize',positionChatKeyboard);body.addEventListener('scroll',holdChatBackground,{passive:true});window.addEventListener('scroll',holdChatBackground,{passive:true});
}
function endChatKeyboard(){if(!chatKeyboard)return;const state=chatKeyboard;chatKeyboard=null;clearTimeout(state.focusTimer);if(state.input)state.input.style.opacity=state.inputOpacity;document.body.removeEventListener('scroll',holdChatBackground);window.removeEventListener('scroll',holdChatBackground);window.visualViewport?.removeEventListener('resize',positionChatKeyboard);window.visualViewport?.removeEventListener('scroll',positionChatKeyboard);window.removeEventListener('resize',positionChatKeyboard);document.documentElement.classList.remove('br-chat-keyboard');document.documentElement.style.overflow=state.htmlOverflow;if(state.bodyStyle===null)document.body.removeAttribute('style');else document.body.setAttribute('style',state.bodyStyle);state.parent.style.minHeight=state.parentMin;for(const name of ['--br-composer-top','--br-composer-left','--br-composer-width'])state.form.style.removeProperty(name);if(state.iosScroll)document.body.scrollTop=state.bodyTop;else window.scrollTo({left:state.x,top:state.y,behavior:'instant'});}
function init(){if(root||!$('mainApp'))return;const style=document.createElement('style');style.textContent=`.cb-board>.battle-picker{position:absolute;grid-area:2/1/3/3;align-self:center;justify-self:center;z-index:20;--picker-x:-115px}
.br-root.raid-emotes{position:absolute;pointer-events:none;margin:0;padding:0;max-width:none;z-index:3}
.raid-emotes .battle-picker{position:absolute;top:3.75%;transform:translate(-50%,-50%);pointer-events:auto}
.battle-picker .br-reactions{position:absolute;left:50%;top:48px;transform:translateX(var(--picker-x));gap:2px;padding:4px;background:#fffaf0;border:1px solid #f4dcb9;border-radius:16px;box-shadow:0 4px 14px #10172f50;width:max-content;z-index:10}
.battle-picker .br-reactions[hidden],.raid-emotes[hidden],.raid-emotes .battle-picker[hidden]{display:none!important}
.br-root .battle-picker .br-reaction{width:42px;min-width:0;padding:2px}
.cb-live .cb-knight .br-bubble,.raid-emotes .br-bubble{display:grid;place-items:center;position:absolute;pointer-events:none;min-width:0;min-height:0;width:35px;height:35px;background:#fffdf4;border-radius:13px;padding:0;box-shadow:0 2px 6px #11163355;line-height:0;z-index:8}
.cb-live .cb-knight .br-bubble{left:50%;top:-5px;transform:translateX(-50%)}
.raid-emotes .br-bubble.is-showing{transform:translate(-50%,-50%)}
.cb-live .br-bubble .br-sticker,.raid-emotes .br-bubble .br-sticker{width:34px;height:34px}
@media(prefers-reduced-motion:no-preference){.raid-emotes .br-bubble .br-sticker{animation:br-sticker-bob .35s ease-in-out 2}}
.br-root .br-games{display:grid;grid-template-columns:repeat(5,1fr);border-radius:14px;padding:4px;background:#e7ecf4;gap:3px;margin:8px 0 10px}
.br-root .br-games .br-game-pick{font:inherit;font-weight:700;font-size:14px;min-width:0;padding:8px 0;min-height:38px;border:0;color:#535e74;background:none;box-shadow:none;border-radius:10px}
.br-root .br-games .br-game-pick[aria-pressed=true]{color:#253569;background:white;box-shadow:0 2px 5px #162d5117}
.br-root .br-hero{display:flex;flex-direction:column;justify-content:center;gap:7px;padding:18px 5%;min-height:clamp(105px,29vw,152px);background-size:cover;background-position:center 45%;color:white;border-radius:20px;margin-bottom:10px;box-sizing:border-box;background-color:#1e2944}
.br-root .br-hero-dragon{background-position:center top;background-size:100% auto}
.br-root .br-hero strong{font-size:clamp(22px,6vw,31px);letter-spacing:-.045em;color:#ffe693}
.br-root .br-hero span{font-size:clamp(12px,3.3vw,15px);font-weight:550;color:#fff}
.br-create-sheet .br-choice-field[hidden],.br-create-sheet #brDays[hidden]{display:none!important}
.br-create-sheet :is(#brLevel,#brGame)+.br-choice-panel .br-choice-buttons{display:flex;flex-wrap:nowrap}
.br-create-sheet :is(#brLevel,#brGame)+.br-choice-panel .br-choice{padding-inline:1px;font-size:13px}
.br-root [data-person]{cursor:pointer;pointer-events:auto}
.br-root .cb-camp .cb-knight .cb-replay{position:absolute;inset:-5px;z-index:4;cursor:pointer;background:transparent;border:0;box-shadow:none;border-radius:8px;padding:0;min-width:0;min-height:0}
.cb-camp .cb-knight>div>canvas{pointer-events:none;position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity .15s}
.cb-camp .cb-knight>div.br-entering>img{opacity:0;animation:none}
.cb-camp .cb-knight>div.br-entering>canvas{opacity:1}
.br-root .br-wait-layout .br-stage.br-raid-stage{background-image:linear-gradient(0deg,#17152df5,#1a143546),url('./raid/world.webp');background-color:#251a37;background-size:cover,100% auto;background-position:center top;background-repeat:no-repeat}
.br-root .br-wait-layout .br-stage.br-raid-stage:before{content:"드래곤 레이드";font-size:clamp(14px,4vw,20px);padding:6px 8px;background:#352137;transform:translateX(-50%)}
.br-root .br-wait-layout .br-stage.br-raid-stage:after,.br-raid-stage .br-grass-tuft,.br-raid-stage .br-farm-flower{display:none}
.br-root .br-wait-layout .br-stage.br-raid-stage.br-zombie{background-image:linear-gradient(0deg,#111934bd,#1119340a),url('./zombie/gate.webp');background-size:cover;background-position:center}
.br-root .br-stage.br-raid-stage.br-zombie:before{content:"좀비 디펜스"}
.br-root .br-wait-layout .br-stage.br-raid-stage.br-seats-1{grid-template-columns:minmax(0,1fr);justify-items:center}
.br-root .br-raid-stage.br-seats-1 .br-podium{width:120px}
.br-create-sheet .br-dragon-cap .br-choice-buttons.is-capacity{grid-template-columns:repeat(4,minmax(0,1fr))}
.br-create-sheet #brCount+.br-choice-panel .br-choice-buttons{display:flex;flex-wrap:wrap}
.br-create-sheet #brCount+.br-choice-panel .br-choice{flex:1;padding-inline:3px;min-width:42px}
.br-create-sheet .br-choice-field[hidden],.br-create-sheet #brDays[hidden]{display:none!important}
.br-root .br-stage-card:has(.br-raid-stage) .br-section-head h2{display:none}
.br-root .br-stage-card:has(.br-raid-stage) .br-section-head :is(.br-watch-list,small){display:inline-flex;align-items:center;justify-content:center;width:auto;min-height:30px;padding:4px 6px;background:#19152ec9;border:1px solid #ffd991;border-radius:15px;color:#ffedb8;font-size:11px;white-space:nowrap}
.br-root .br-raid-stage .br-podium .br-platform:before{background:radial-gradient(#77718c,#3c3558 68%);border-color:#f6cf73}
.br-root .br-raid-stage .br-podium.is-ready .br-platform:before{background:radial-gradient(#5cddd3,#146b78);border-color:#8bffef}
.br-root .br-wait-layout .br-stage [data-person][role=button]{position:relative;z-index:5;pointer-events:auto}
.br-root .br-wait-layout .br-stage-card:has(.br-raid-stage){background:#211932;border-color:#594470;box-shadow:0 4px #352642,0 12px 22px #1e173022}
.br-root .br-raid-stage .br-podium .br-front-blooms{display:none}
.br-root .br-stage.br-raid-stage .br-podium .br-platform{background:#3b324b}
.br-root .br-stage-card:has(.br-raid-stage) .br-stage{background-size:cover,100% auto}
.br-root .br-wait-header h1{overflow-wrap:anywhere;word-break:keep-all}
`;document.head.append(style);root=document.createElement('section');root.id='battleRoomScreen';root.className='hidden br-root';$('mainApp').appendChild(root);root.addEventListener('click',handle);root.addEventListener('keydown',e=>{if(e.target.matches('[role=button][data-person]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click();}});document.addEventListener('pointerdown',e=>{if(reactionsOpen&&!e.target.closest('.br-reaction-dock')){reactionsOpen=false;renderChat(saveChat());}});root.addEventListener('keydown',e=>{if(e.key==='Escape'&&reactionsOpen){reactionsOpen=false;renderChat(saveChat());root.querySelector('[data-br="reactionsToggle"]')?.focus({preventScroll:true});}});root.addEventListener('pointerdown',e=>{if(e.target.id==='brChatInput')focusChatWithoutPan(e);else startSendPress(e);});root.addEventListener('pointerup',finishSendPress);root.addEventListener('pointercancel',()=>{sendPress=null;});root.addEventListener('focusin',e=>{if(e.target.id==='brChatInput')beginChatKeyboard();});root.addEventListener('focusout',e=>{if(e.target.id==='brChatInput')setTimeout(()=>{if(document.activeElement?.id!=='brChatInput')endChatKeyboard();},180);});root.addEventListener('keydown',e=>{if(e.target.id==='brChatInput'&&e.key==='Enter'&&e.isComposing)e.preventDefault();});root.addEventListener('submit',e=>{if(e.target.id==='brChatForm'){e.preventDefault();sendChat('text',$('brChatInput').value);}});
 const legacyOpen=window.hsmOpenFriendBattle_,legacyLive=window.hsmBattleInProgress_;window.hsmOpenFriendBattle_=async game=>{if(legacyLive?.())return legacyOpen();return open(game);};window.hsmBattleInProgress_=()=>!!raidDialog||!!(visible()&&live())||busy||!!legacyLive?.();
 // The existing shortcut has a private listener. Route the shortcut before it fires.
 document.addEventListener('click',e=>{if(e.target.closest('#fbShortcut')){e.preventDefault();e.stopImmediatePropagation();window.hsmOpenFriendBattle_();}},true);
 const hide=window.hideAllStudentMainScreens_;window.hideAllStudentMainScreens_=function(){endChatKeyboard();if(room?.spectator){api('Unwatch',{id:room.id}).catch(()=>{});room=null;epoch++;signature='';}stopEntrances();root.classList.add('hidden');window.HSMBattleAudio?.update(null,false);closeModal();return hide.apply(this,arguments);};
 document.addEventListener('click',async e=>{if(replay||!visible())return;const target=e.target.closest('#hsmMobileNav button,#hsmGlobalBackButton,#testMenuButton,#vocabMenuButton,#myPageMenuButton,#rankingMenuButton,#accountMenuButton,#hsmMobileMore [onclick^="hsmMobileNavigate_"]');if(!target||target.dataset.mobileMenu==='more')return;e.preventDefault();e.stopImmediatePropagation();if(busy)return;busy=true;epoch++;try{if((live()||room?.spectator)&&!await leave())return;root.classList.add('hidden');closeModal();replay=true;if(target.id==='hsmGlobalBackButton')window.showMyPage();else target.click();}catch(err){toast(err.message);}finally{replay=false;busy=false;}},true);
 setInterval(()=>{if(chatKeyboard&&(!visible()||!$('brChatInput')))endChatKeyboard();if(owner!==who()){owner=who();reset();}refresh();tick();},500);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopEntrances();if(!document.hidden){lastPoll=0;refresh(true);ensureAnimation();}});
}
window.addEventListener('online',()=>{lastPoll=0;refresh(true);});
window.addEventListener('offline',()=>{connectionLost=true;updateRecovery();});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();

