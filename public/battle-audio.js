/* Battle-only audio. No score or network synchronization changes. */
(function(){
'use strict';
const key='hsmBattleAudio:v1',urls={bgm:'./audio/fluffing-a-duck.mp3',correct:'https://assets.mixkit.co/active_storage/sfx/2870/2870-preview.mp3',wrong:'https://assets.mixkit.co/active_storage/sfx/1110/1110-preview.mp3'};
let prefs={bgm:true,sfx:true};try{const p=JSON.parse(localStorage.getItem(key));for(const k of ['bgm','sfx'])if(typeof p?.[k]==='boolean')prefs[k]=p[k];}catch(_){}
let ctx,playing=null,active=false,roomId='',round=-1,seen='',generation=0;
const buffers={},pending={},failed={},effects=new Set();
async function load(name){if(Date.now()<(failed[name]||0))return null;if(buffers[name])return buffers[name];if(pending[name])return pending[name];pending[name]=(async()=>{
 let cache,response;try{cache=await caches.open('hsm-battle-audio-v1');response=await cache.match(urls[name]);}catch(_){}
 if(!response){response=await fetch(urls[name]);if(!response.ok)throw Error('audio unavailable');try{await cache?.put(urls[name],response.clone());}catch(_){}}
 const data=await response.arrayBuffer();return buffers[name]=await ctx.decodeAudioData(data);
})().catch(()=>{failed[name]=Date.now()+30000;return null;}).finally(()=>delete pending[name]);return pending[name];}
function stop(){generation++;if(playing){try{playing.stop();}catch(_){}playing=null;}for(const s of effects){try{s.stop();}catch(_){}}effects.clear();}
function source(buffer,volume,loop){const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buffer;s.loop=loop;g.gain.value=volume;s.connect(g);g.connect(ctx.destination);s.onended=()=>{s.disconnect();g.disconnect();effects.delete(s);};s.start();return s;}
let castleMusic=false,fanFareRoom='';
// One mixed volley per reveal, even if both teams strike together.
const siegeBuffers=new Map();
function playSiege(state,siegeType){
 const collapse=state.blue===0||state.red===0;
 const types=new Set();
 for(const side of ['blue','red']){
  if(!state.damage?.[side])continue;
  const effect=state.effects?.[side]||'';
  for(const part of effect.split('·'))types.add(siegeType(part));
 }
 const key=[collapse,...Array.from(types).sort()].join('/');
 if(!siegeBuffers.has(key)){
  const rate=ctx.sampleRate;
  const buffer=ctx.createBuffer(1,Math.ceil(rate*(collapse?1.85:1.02)),rate);
  const data=buffer.getChannelData(0);
  function burst(start,duration,hz,level,texture,cutoff){
   let noise=0,phase=0;
   const offset=Math.round(start*rate);
   for(let j=0;j<duration*rate&&offset+j<data.length;j++){
    const t=j/rate,q=t/duration;
    noise+=cutoff*(Math.random()*2-1-noise);
    phase+=2*Math.PI*hz*(.4+Math.exp(-7*q))/rate;
    data[offset+j]+=level*Math.min(1,t*500)*(1-q)**3*(Math.sin(phase)+texture*noise);
   }
  }
  for(const type of types){
   switch(type){
    case 'arrow':
    case 'fire':
     burst(0,.15,630,.36,.44,.85);
     burst(.06,.38,1470,.085,1.4,.45);
     burst(.45,.18,274,.48,1.8,.56);
     if(type==='fire'){
      burst(.04,.51,222,.21,3,.34);
      for(let i=0;i<7;i++)burst(.45+i*.045,.11,920,.12,2,.89);
     }
     break;
    case 'cannon':
     burst(0,.34,155,.42,1.1,.32);
     burst(.45,.56,128,.56,1.45,.38);
     break;
    case 'bolt':
     burst(.15,.29,1290,.26,1.5,.9);
     for(let i=0;i<5;i++)burst(.43+i*.031,.08,730,.26,2,.9);
     burst(.46,.55,164,.46,2,.32);
     break;
    case 'meteor':
     burst(0,.51,780,.29,1.6,.48);
     burst(.22,.44,290,.35,2,.22);
     burst(.45,.56,100,.69,2.1,.21);
     burst(.54,.45,164,.37,1.9,.32);
     break;
   }
  }
  if(collapse){
   burst(.51,1.33,92,.31,4,.08);
   for(let i=0;i<45;i++){
    const q=Math.random();
    burst(.54+q*1.08,.05+.17*Math.random(),180+Math.random()*510,.17*(1-q*.7),1.6,.65);
   }
  }
  for(let i=0;i<data.length;i++)data[i]=Math.tanh(data[i]);
  if(siegeBuffers.size>=8)siegeBuffers.delete(siegeBuffers.keys().next().value);
  siegeBuffers.set(key,buffer);
 }
 effects.add(source(siegeBuffers.get(key),.46,false));
}
function castleSound(notes,step,volume,loop=false){
 const rate=ctx.sampleRate;
 const buffer=ctx.createBuffer(1,Math.ceil(rate*step*notes.length),rate);
 const samples=buffer.getChannelData(0);
 for(let i=0;i<samples.length;i++){
  const time=i/rate,index=Math.min(notes.length-1,Math.floor(time/step)),t=time-index*step;
  const pitch=notes[index];
  const phase=2*Math.PI*pitch*t;
  const envelope=Math.min(1,t*80)*Math.min(1,(step-t)*40)*Math.exp(-5*t);
  samples[i]=envelope*(Math.sin(phase)+.3*Math.sin(phase*2)+.32*Math.sin(phase/2));
 }
 return source(buffer,volume,loop);
}
function castleFeedback(r,visible){
 if(r?.settings?.game!=='castle'||r.status!=='finished'||!r.castle||r.castle.forfeit||fanFareRoom===r.id)return;
 const me=r.members.find(m=>m.id===r.me&&!m.left);
 if(!me||!['blue','red'].includes(me.side))return;
 fanFareRoom=r.id;
 if(!visible||document.hidden||!prefs.sfx||ctx?.state!=='running')return;
 const tiebreak=r.castle.blue===0&&r.castle.red===0&&r.castle.tiebreakWinner;
 const tie=r.castle.blue===r.castle.red&&!tiebreak;
 const victory=tiebreak?me.side===tiebreak:!tie&&r.castle[me.side]===Math.max(r.castle.blue,r.castle.red);
 const notes=tie?[392,494,587,494]:victory?[392,523,659,784,659,784,1047,1047,1319,1568]:[440,392,330,294,220];
 effects.add(castleSound(notes,victory ? .14 : .22,victory ? .13 : .09));
}
let festivalPhase='';
function festivalMusic(){
 const calm=festivalPhase==='lobby'||festivalPhase==='awards';
 const step=calm ? .29:festivalPhase==='final' ? .183:.225;
 const tune=calm?[659,0,784,880,784,659,523,0,587,0,659,784,659,587,494,0,440,523,659,880,784,0,659,523,587,659,587,494,523,0,392,0]:
 [523,659,784,0,1047,784,659,784,880,0,784,659,587,494,392,494,440,523,659,880,1047,880,784,659,587,784,988,784,659,587,523,392];
 const rate=ctx.sampleRate,b=ctx.createBuffer(1,Math.round(rate*step*tune.length),rate),a=b.getChannelData(0);
 for(let n=0;n<tune.length;n++){
  const bass=[131,131,98,98,110,87,98,131][n>>2]*(n%4===2?1.5:1);
  for(let i=Math.round(rate*step*n);i<Math.round(rate*step*(n+1));i++){
   const t=i/rate-n*step,u=t*2*Math.PI,f=tune[n]*u;
   const note=(Math.sin(f)+.18*Math.sin(f*2))*Math.exp(-10*t);
   const beat=n%2?0:.74*Math.sin(u*bass)*Math.exp(-7*t);
   const tap=calm?0:(n%2 ? .16*Math.sin(u*5300):.55*Math.sin(u*(105-170*t)))*Math.exp(-38*t);
   a[i]=Math.max(0,Math.min(1,t*200,(step-t)*150))*(note+beat+tap);
  }
 }
 return source(b,calm ? .056:.068,true);
}
async function music(){if(!active||document.hidden||!prefs.bgm||!ctx||ctx.state!=='running'||playing)return;
 if(festivalPhase){playing=festivalMusic();return;}
 if(castleMusic){
 playing=castleSound([196,294,392,466,440,294,392,294,175,262,349,440,392,262,349,262,156,233,311,392,466,392,311,233,147,220,294,370,440,370,294,220],.22,.074,true);
 return;
 }
 const token=generation,buffer=await load('bgm');if(buffer&&token===generation&&active&&!document.hidden&&prefs.bgm&&!playing)playing=source(buffer,.16,true);}
function unlock(){try{
 // iOS Web Audio otherwise follows the ringer/silent switch, unlike media playback.
 try{if(window.navigator?.audioSession&&(prefs.bgm||prefs.sfx))window.navigator.audioSession.type='playback';}catch(_){}
 if(!ctx){ctx=new(window.AudioContext||window.webkitAudioContext)();ctx.onstatechange=()=>{
  if(ctx.state==='interrupted'||ctx.state==='suspended')stop();
  else if(ctx.state==='running')music();
 };}
 const resumed=ctx.resume(); // Called synchronously from a user gesture, before API awaits.
 Promise.resolve(resumed).then(()=>{if(prefs.sfx){load('correct');load('wrong');}if(prefs.bgm)load('bgm');music();}).catch(()=>{});
}catch(_){}}
function update(r,visible,siegeType,streak=0,fast=false){
 const castle=r?.settings?.game==='castle';
 if(castle!==castleMusic){stop();castleMusic=castle;}
 const phase=!castle&&r?.settings&&ctx?.createBuffer?
  (r.status==='waiting'?'lobby':r.status==='finished'?'awards':r.status==='playing'?(r.round>=r.settings.count-3?'final':'play'):''):'';
 const transition=phase!==festivalPhase;
 if(transition){stop();festivalPhase=phase;}
 const next=!!(visible&&!document.hidden&&(phase||r?.status==='playing')&&r.members?.some(m=>m.id===r.me&&!m.left));if(active!==next){active=next;if(!active)stop();}music();castleFeedback(r,visible);
 if(transition&&active&&prefs.sfx&&ctx?.state==='running'){
  if(phase==='awards'&&!r.reason)effects.add(castleSound([392,523,659,784,0,784,880,988,1047,1319,1568],.15,.13));
  if(phase==='play'||phase==='final')effects.add(castleSound(phase==='play'?[392,523,659,784]:[523,784,1047],.13,.11));
 }
 const same=roomId===r?.id&&round===r?.round;roomId=r?.id||'';round=r?.round??-1;
 if(!r?.revealUntil||r.question?.correctId==null)return;
 const event=r.id+':'+r.round;if(seen===event)return;seen=event;
 // Do not replay old feedback when joining/resuming or when muted/hidden.
 if(!same||!active||!prefs.sfx||!ctx||ctx.state!=='running')return;
 if(phase){
  const hit=r.choice===r.question.correctId;
  const notes=!hit?[330,247,196]:streak===5?[523,659,784,1047,1319,1568]:streak===3?[523,659,784,1047]:fast?[784,1047,1568]:[659,988];
  effects.add(castleSound(notes,hit ? .105:.13,hit ? .13:.095));return;
 }
 if(castle && (r.castle?.damage?.blue || r.castle?.damage?.red)){
  playSiege(r.castle,siegeType);
 }
 const buffer=buffers[r.choice===r.question.correctId?'correct':'wrong'];if(buffer)effects.add(source(buffer,r.choice===r.question.correctId ? .55 : .35,false));
}
function toggle(name){if(!['bgm','sfx'].includes(name))return;prefs[name]=!prefs[name];try{localStorage.setItem(key,JSON.stringify(prefs));}catch(_){}if(name==='bgm'&&!prefs.bgm){generation++;if(playing){try{playing.stop();}catch(_){}playing=null;}}if(name==='sfx'&&!prefs.sfx){for(const s of effects){try{s.stop();}catch(_){}}effects.clear();}unlock();}
// Touch-end runs inside Safari's trusted activation, before any async room request.
document.addEventListener('touchend',e=>{if(e.isTrusted&&e.target.closest?.('#battleRoomScreen:not(.hidden) [data-br],.br-audio-settings [data-br]'))unlock();},{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden){active=false;round=-1;stop();}else if(ctx)unlock();});window.addEventListener('pagehide',()=>{active=false;stop();});
window.HSMBattleAudio={unlock,update,stop,toggle,settings:()=>({...prefs})};
})();
