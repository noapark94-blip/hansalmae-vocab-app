/* Battle-only audio. No score or network synchronization changes. */
(function(){
'use strict';
const key="hsmBattleAudio:v1";
let prefs={bgm:true,sfx:true};try{const p=JSON.parse(localStorage.getItem(key));for(const k of ['bgm','sfx'])if(typeof p?.[k]==='boolean')prefs[k]=p[k];}catch(_){}
const modes={solo:'Sprint',castle:'Siege',dragon:'Wyrm',zombie:'Lockdown'};
const bank={Sprint:'Confirm Combo Miss',Siege:'Cannon Wall Confirm Miss Collapse Shield',Wyrm:'Roar Impact Confirm Claw Breath Tail Shield Warning Miss',Lockdown:'Growl Shot Impact Confirm Miss Upgrade Meteor Warning Shield Fuse Detonate Ritual Raise Dispel Inhale Miasma'};
const data=new Map(), live=new Set(), recent=new Map();
let ctx,mode='',song='',silent=false,player=null,previous='',round=-1,seen='',ending='',impact='';
let resuming=false, warming='', queue=[], decoding=0, sessionReady=false;
function unlock(){
 if(!prefs.sfx&&!prefs.bgm)return;
 if(ctx?.state==='running'&&(!song||silent||!prefs.bgm||player?.paused===false))return;
 try{
 if(!sessionReady&&window.navigator?.audioSession){
  try{window.navigator.audioSession.type='playback';sessionReady=true}catch{}
 }
 if(!ctx){
  ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});
  ctx.onstatechange=()=>{if(ctx.state!=='running')quiet();music()};
  warm();
 }
 if(ctx.state!=='running'&&!resuming){
  resuming=true;
  Promise.resolve(ctx.resume()).then(music).catch(()=>{}).finally(()=>{resuming=false});
 }
 music();
 }catch{resuming=false}
}
// Keep effect decoding away from bursty input events. Prioritize the opening cues.
function pump(){
 while(decoding<3&&queue.length){
  const n=queue.shift();
  if(data.has(n))continue;
  decoding++;data.set(n,null);
  fetch('./sound24/SFX/'+n+'.mp3',{priority:'low'}).then(r=>{if(!r.ok)throw Error();return r.arrayBuffer()})
   .then(b=>ctx.decodeAudioData(b)).then(b=>data.set(n,b))
   .catch(()=>{data.delete(n);warming=''}).finally(()=>{decoding--;pump()});
 }
}
function warm(){
 if(!ctx||!prefs.sfx||!mode||warming===mode)return;
 warming=mode;
 queue=(bank[mode]+' Countdown Win Loss').split(' ').filter(n=>!data.has(n));
 pump();
}
const lead={Combo:.122,Claw:.024,Tail:.016,Breath:.016,Growl:.015,Warning:.016,Meteor:.018,Roar:.03,Wall:.035,Shot:.018,Shield:.018,Cannon:.019,Collapse:.022,Confirm:.016,Miss:.017,Upgrade:.018,Countdown:.022};
const critical=new Set(['Detonate','Raise','Miasma','Impact','Shot','Wall','Collapse','Shield','Win','Loss']);
function fx(n,v=.52,rate=1,offset=0){
 if(!mode||silent||document.hidden||!prefs.sfx||ctx?.state!=='running'||!data.get(n)||live.size>=8)return;
 // Reserve two voices for hits, defense and result cues.
 if(live.size>=6&&!critical.has(n))return;
 const now=performance.now();
 if(now-(recent.get(n)??-999)<85)return;
 recent.set(n,now);
 const a=ctx.createBufferSource(),g=ctx.createGain();
 a.buffer=data.get(n);a.playbackRate.value=rate;g.gain.value=Math.min(.65,v);
 a.connect(g);g.connect(ctx.destination);live.add(a);a.onended=()=>{live.delete(a);a.disconnect();g.disconnect()};a.start(0,(lead[n]||0)+offset);
 // During rapid defense volleys, fade only the tail of a busy voice.
 if(mode==='Lockdown'&&live.size>=3&&['Confirm','Impact','Shot'].includes(n)&&g.gain.linearRampToValueAtTime){
  const end=ctx.currentTime+(n==='Shot'?.31:.27);
  g.gain.setValueAtTime(g.gain.value,end-.045);
  g.gain.linearRampToValueAtTime(0,end);a.stop(end);
 }
 return ()=>{if(!live.has(a))return;
  const at=ctx.currentTime;
  g.gain.cancelScheduledValues(at);g.gain.setValueAtTime(g.gain.value,at);
  g.gain.linearRampToValueAtTime(0,at+.05);a.stop(at+.05)
 }
}
function quiet(){for(const a of live)a.stop();live.clear();recent.clear()}
// Keep one media element and its audio graph across phases and rematches.
function prepareTrack(name){
 if(!ctx||!name||!prefs.bgm||silent||document.hidden)return;
 if(!player){
  player=new Audio();player.loop=true;player.preload='auto';
  try{
   const src=ctx.createMediaElementSource(player),gain=ctx.createGain();
   gain.gain.value=.22;src.connect(gain);gain.connect(ctx.destination);
  }catch{player.volume=.22}
 }
 if(player.title===name&&!player.error)return;
 player.pause();player.title=name;player.src='./sound24/BGM/'+name+'.mp3';
}
function music(){
 if(!song||silent||document.hidden||!prefs.bgm||ctx?.state!=='running'){
 if(player)player.pause();return;
 }
 prepareTrack(song);
 if(player.paused)player.play().catch(()=>{})
}
function stop(){queue=[];warming='';mode=song='';silent=false;quiet();music();previous='';round=-1}
function scene(m,s=m,mute=false){
 if(mode===m&&song===s&&silent===mute)return;
 if(mode!==m){quiet();mode=m;warm()}
 song=s;silent=mute;if(mute)quiet();music()
}
function update(r,visible,type,streak=0,fast=false){
 if(!visible||!r?.members?.some(m=>m.id===r.me&&!m.left)){if(mode)stop();return}
 const game=r.settings?.game,castle=game==='castle',m=modes[game]||'Sprint',playing=r.status==='playing';
 const same=previous===r.id&&round===r.round;
 scene(m,playing?m:'');
 if(r.status==='waiting'){
  warm();
  if(!window.navigator?.connection?.saveData&&!/2g|3g/.test(window.navigator?.connection?.effectiveType||'')&&player?.title!==m)prepareTrack(m);
 }
 previous=r.id;round=r.round;
 if(r.status==='finished'&&ending!==r.id){
 ending=r.id;
 if(!r.reason&&!r.castle?.forfeit){
 const c=r.castle,side=r.members.find(p=>p.id===r.me)?.side;
 if(!castle)fx('Win',.3);
 else if(c&&side)fx((c.tiebreakWinner?side===c.tiebreakWinner:c[side]===Math.max(c.blue,c.red))?'Win':'Loss',.42)
 }
 }
 const id=r.id+'/'+r.round;
 if(!playing||!r.revealUntil||r.question?.correctId==null||seen===id)return;
 seen=id;if(!same)return;
 fx(r.choice!==r.question.correctId?'Miss':!castle&&(fast||streak===3||streak===5)?'Combo':'Confirm',.39);
 if(castle&&(r.castle?.damage?.blue||r.castle?.damage?.red))fx('Cannon',.36)
}
function wall(id,fall){
 if(mode!=='Siege'||impact===id)return;
 impact=id;fx(fall?'Collapse':'Wall',.62)
}
function toggle(n){
 if(!['bgm','sfx'].includes(n))return;
 prefs[n]=!prefs[n];try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}
 if(!prefs.sfx){queue=[];warming='';quiet()}
 unlock();warm();music()
}
document.addEventListener('visibilitychange',()=>{if(document.hidden){quiet();music()}else if(ctx)unlock()});
window.addEventListener('pagehide',stop);
document.addEventListener('touchend',e=>{if(e.target.closest?.('[data-br]'))unlock()},{capture:true,passive:true});
window.HSMBattleAudio={unlock,update,stop,toggle,scene,fx,wall,settings:()=>({...prefs})}
})();
