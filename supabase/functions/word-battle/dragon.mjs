import * as zombie from './zombie.mjs'
import {label,wrong} from '../_shared/quiz.mjs';
function plan(level,phase,turn){
 const cutoff=[.4,.4,.5,.6][level],rage=phase<=cutoff
 let kind=phase>.7?'claw':'breath'
 if(level===0)kind=rage?'breath':'claw'
 if(level===1&&rage&&turn%2===0)kind='tail'
 if(level===2&&rage&&turn%3!==2)kind='tail'
 if(level===3&&rage)kind=turn%2===0?'combo':'inferno'
 const name={claw:phase>.7?'발톱 공격':'강화 발톱',breath:rage?'광폭 브레스':'화염 브레스',tail:'꼬리 휩쓸기',combo:'발톱 연계',inferno:'강화 브레스'}[kind]
 return {kind,rage,cutoff,name,move:phase<=.15?'최후의 일격':name}
}
function defense(s){
 const alive=live(s),n=alive.length,phase=s.boss/s.total
 const need=!s.mode&&phase<=.7?(s.level>=2?n:Math.ceil(2*n/3)):0
 const times=alive.map(p=>s.answers[p.id]).filter(a=>a?.ok).map(a=>a.when).sort((a,b)=>a-b)
 return {need,times,blocked:need>0&&times.length>=need,...plan(s.level,phase,s.turn)}
}
function raidHP(level,N,n,endless=false){
 if(n===1)return [1400,2000,2500,3100][level]
 if(endless)return Math.round(raidHP(level,20,n)*1.32)
 // HP per player per question. Columns correspond to 2–8 active players.
 // Calibrated separately for the two supported lengths. Preserve legacy rooms.
 const per=N===20?[
  [54,54,53,51,52,51,50],
  [78,80,80,79,79,78,77],
  [96,98,97,96,95,94,93],
  [120,123,126,127,126,126,126]
 ]:N===30?[
  [54,54,53,51,52,51,50],
  [79,81,81,80,80,79,78],
  [97,99,98,97,96,95,94],
  [120,123,126,127,126,126,126]
 ]:[
  [53,53,52,50,51,50,49],
  [74,75,74,72,72,71,70],
  [94,97,97,96,95,94,93],
  [119,122,125,126,125,125,125]
 ]
 return per[level][n-2]*N*n
}
function raidExtra(n){return [0,0,25,55,100,140,180,225,270][n]||0}
function raidLoss(level,N,n,good,phase,endless){
 const scale=[.62,.94,1.26,1.60][level]*10/N*(endless?1.32:1)
 const power=phase>.7?10:phase>.4?16:23
 let raw=power*(1-good/n)+(good?0:6)
 if(phase<=.15)raw+=9
 return Math.max(1,Math.round(raw*scale))
}

function shuffle(input){
 let a=[...input]
 for(let i=a.length-1;i;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a
}
function fresh(mode,level,size,N,limit){
 return {mode,level,size,N,limit,stage:'room',players:[],watch:[],log:[],hp:100,streak:0,army:[],turn:0,answers:{},chain:0}
}
function resizeDragon(s,left){
 const newTotal=raidHP(s.level,s.N,left,s.settings?.endless)
 s.boss=s.boss>0?Math.max(1,Math.round(newTotal*s.boss/s.total)):0
 s.total=newTotal
}
function live(s){return s.players.filter(a=>!a.out)}
function start(s,now){
 s.start=now;s.stage='playing';s.turn=s.log.length;s.lock=null;s.answers={};deal(s)
 let num=live(s).length
 if(!s.turn)s.total=s.boss=raidHP(s.level,s.N,num,s.settings?.endless)
}
function answer(s,id,k,i,now){
 if(now<s.start||s.stage!=='playing'||s.lock!==null||k!==s.turn||s.answers[id]||!live(s).some(p=>p.id===id)||i<0||i>3||!Number.isInteger(i)||now>=s.start+s.limit)return false
 s.answers[id]={i,when:now,ok:s.cards[id][5]===i}
 if(live(s).every(p=>s.answers[p.id]))resolveRound(s,now)
 return true
}
function attackPower(streak){
 const v=streak%5
 return v===0?200:v===3?150:100
}
// Only personal hits count here. Each round already caps hit to HP after team damage.
export function damageTable(players,log){
 const totals=new Map(players.map(p=>[p.id,0]))
 for(const a of log){
  const raw=a.streaks.reduce((n,[,streak])=>n+attackPower(streak),0)
  if(!raw)continue
  for(const [id,streak] of a.streaks)totals.set(id,totals.get(id)+a.hit*attackPower(streak)/raw)
 }
 const rows=players.map(({id})=>({id,damage:Math.round(totals.get(id)*10)/10}))
 rows.sort((a,b)=>b.damage-a.damage||a.id-b.id)
 rows.forEach((p,i)=>p.rank=i&&p.damage===rows[i-1].damage?rows[i-1].rank:i+1)
 return rows
}
// Compare personal damage only, using the same rounded values as the results screen.
function setRaidShares(s){
 const damage=new Map(damageTable(s.players,s.log).map(r=>[r.id,r.damage]))
 const active=live(s)
 const avg=active.reduce((sum,p)=>sum+damage.get(p.id),0)/active.length
 for(const p of active)p.raidPct=avg?Math.max(70,Math.min(130,Math.round(100*damage.get(p.id)/avg))):70
}
function resolveRound(s,now){
 if(s.lock!==null)return
 let list=live(s),n=list.length,good=list.filter(p=>s.answers[p.id]?.ok).length,all=n>=2&&good===n
 let a={guard:defense(s),n,good,all,hp:s.hp,boss:s.boss,loss:0,hit:0,extra:0,streaks:[],shots:[],enemies:structuredClone(s.army),phase:s.boss/s.total,heal:0}
 s.chain=all?s.chain+1:0;a.chain=s.chain
 for(let p of list){
 let ans=s.answers[p.id]
 p.idle=ans?0:p.idle+1
 if(p.idle>=3)p.out=true
 p.streak=ans?.ok?p.streak+1:0
 if(!ans?.ok)continue
 p.good++;let damage=attackPower(p.streak)
 a.streaks.push([p.id,p.streak]);a.hit+=damage
 a.shots.push({id:p.id,target:-1})
 }
 let final=a.phase<=.15,blocked=a.guard.blocked
 let available=s.boss
 if(final&&!blocked)a.hit=Math.floor(a.hit/2)
 a.extra=all?Math.min(raidExtra(n),available):0
 a.hit=Math.min(a.hit,available-a.extra)
 s.boss-=a.hit+a.extra
 if(s.boss&&good<n&&!blocked)a.loss=Math.min(s.hp,raidLoss(s.level,s.N,n,good,a.phase,s.settings?.endless))
 if(a.loss&&['combo','inferno'].includes(a.guard.kind))a.loss=Math.min(s.hp,Math.ceil(a.loss*1.15))
 a.combo=a.guard.kind==='combo'&&good<n&&s.boss>0
 a.blocked=blocked
 s.hp=Math.max(0,s.hp+a.heal-a.loss)
 let left=live(s).length
 if(left<n){
 if(s.mode)s.army=s.army.slice(0,Math.ceil(s.army.length*left/n))
 else if(left>=2){resizeDragon(s,left)}
 }
 a.after=s.hp;a.afterBoss=s.boss;a.remaining=s.army.length
 s.lock=Math.max(now+.4,s.start+1.45);s.log.push(a)
 const minimum=s.size===1?1:2
 s.end=s.hp===0||left<minimum||(!s.mode&&s.boss===0)||(!s.settings?.endless&&s.turn+1===s.N)
 if(s.end)s.win=s.hp>0&&left>=minimum&&(s.mode===1||s.boss===0)
}
function advance(s,now){
 if(s.stage!=='playing')return
 if(s.lock===null&&now>=s.start+s.limit)resolveRound(s,now)
 if(s.lock!==null&&now>=s.lock+(s.mode?3:s.log.at(-1)?.combo?4.5+3.35/.91:4.5)){
 if(s.end){
  s.stage='result';s.finish=now
  if(s.settings?.endless)setRaidShares(s)
 }
 else start(s,now+.65)
 }
}
function fail(message){throw Error(message)}
function clean(s){return label(s).replace(/\s+/g,' ').trim()}
function key(s){return clean(s).normalize('NFKC').toLowerCase()}
function deck(rows,N,size){
 const byWord=new Map()
 for(const row of rows){
  let w=clean(row.word),m=clean(row.meaning)
  if(!w||!m||w.length>38||m.length>76)continue
  if(byWord.has(key(w))&&byWord.get(key(w))?.meaning!==m){byWord.set(key(w),null);continue}
  byWord.set(key(w),{word:w,meaning:m})
 }
 const seen=new Set(),pool=shuffle([...byWord.values()].filter(Boolean)).filter(r=>{
  if(seen.has(key(r.meaning)))return false
  seen.add(key(r.meaning));return true
 }).slice(0,N?Math.max(40,N*size):Math.max(80,30*size))
 if(pool.length<Math.max(N,size+3))fail('서로 다른 단어가 부족해요. Day 범위를 늘려주세요.')
 return pool
}
function deal(s){
 if(!s.turn)shuffle(s.players).forEach((p,i)=>p.offset=Math.floor(i*s.pool.length/s.players.length))
 let words=live(s).map(p=>[p.id,s.pool[(p.offset+s.turn)%s.pool.length]])
 let skip=new Set(words.map(([,x])=>x.meaning)),others=s.pool.filter(x=>!skip.has(x.meaning))
 s.cards={}
 for(const [id,row] of words){
  const reverse=s.settings?.mode==='korToEng'||(s.settings?.mode==='mixed'&&s.turn%2===1)
  const target=reverse?row.word:row.meaning
  let opts=shuffle([target,...wrong(row,others,reverse?'korToEng':'engToKor',shuffle)])
  if(opts.length!==4)fail('다른 뜻이 있는 단어장을 선택해주세요.')
  s.cards[id]=[reverse?row.meaning:row.word,...opts,opts.indexOf(target)]
 }
}
function member(s,uid,name){
 let id=0
 while(s.players.some(p=>p.id===id))id++
 return {uid,id,name,visit:crypto.randomUUID(),ready:id===0,good:0,streak:0,idle:0}
}
function show(s,uid,now){
 const {z,pool,cards,watch,players,answers,secret,watchInfo,seen,...state}=s
 const me=players.find(p=>p.uid===uid)?.id??-1
 if(me<0&&!watch.includes(uid))fail('참여 중인 방이 아니에요.')
 const q=cards?.[me]
 const locked=s.lock!=null
 return {...state,...(!z&&s.stage==='result'?{damageRanks:damageTable(players,s.log)}:{}),me,locked:!!secret,watchers:me===0?watch.map(k=>watchInfo?.[k]).filter(Boolean):[],
  serverTime:now,watch:Array(watch.length).fill(-1),
  players:players.map(({uid,offset,card,next,ahead,serial,cursor,previous,left,skip,queue,misses,offer,record,badges,...p})=>({...p,online:!seen?.[uid]||now-seen[uid]<24})),
  ...zombie.view(s,uid),q:z?zombie.view(s,uid).q:!s.entry&&q&&now>=s.start?q.slice(0,locked?6:5):null,
  answers:Object.fromEntries(Object.entries(answers).map(([id,v])=>[id,+id===me?v:{ok:v.ok,when:v.when}]))}
}
function transition(s,uid,name,op,p,now){
 const user=s.players.find(v=>v.uid===uid),watch=s.watch.includes(uid)
 if(s.stage==='closed')fail('종료된 방이에요.')
 if(!user&&!watch){
  if(op==='watch'&&s.watch.length<3&&s.stage!=='result'){s.watch.push(uid);return true}
  if(op==='join'&&s.stage==='room'&&s.players.length<s.size){s.players.push(member(s,uid,name));return true}
  fail('입장할 수 없는 방이에요.')
 }
 if(op==='reaction'){
  if(!user||user.out||s.entry||s.stage!=='playing'||s.end||!['👏','😄','😭','🔥','😛'].includes(p.body))return false
  s.reactions??={}
  if(now-(s.reactions[user.id]?.at??-Infinity)<3)return false
  s.reactions[user.id]={body:p.body,at:now}
  return true
 }
 if(s.settings?.game==='zombie'&&s.stage==='playing'){
 if(op==='leave'){
 if(watch)s.watch=s.watch.filter(x=>x!==uid)
 else if(user){user.out=true;if(s.entry||live(s).length<2)s.stage='closed'}
 return true
 }
 return zombie.step(s,user,op,p,now,s.pool)
 }
 // Only an authenticated player's own rendered frame counts. Spectators
 // never advance the barrier. Refresh acknowledgements for slow clients.
 if(s.stage==='playing'&&s.entry){
  const {deadline,ready}=s.entry
  if(now>=deadline||op==='leave'&&user){
   s.stage='closed';s.entryCancelled=true;delete s.entry;return true
  }
  if(op==='leave'&&watch){s.watch=s.watch.filter(k=>k!==uid);return true}
  if(op!=='poll'||!user||user.out||p.screenReady!==true)return false
  if(ready[user.id]!=null&&now-ready[user.id]<2)return false
  ready[user.id]=now
  if(live(s).every(v=>ready[v.id]!=null&&now-ready[v.id]<=10)){
   delete s.entry;s.start=now+3.5
  }
  return true
 }
 const before=[s.stage,s.turn,s.lock]
 advance(s,now)
 if(s.stage==='result')return before[0]!==s.stage
 if(op==='leave'){
  if(watch)s.watch=s.watch.filter(x=>x!==uid)
  else if(s.stage==='room'){
   s.players=s.players.filter(v=>v!==user)
   if(!s.players.length)s.stage='closed'
   else if(!user.id){s.players[0].id=0;s.players[0].ready=true;s.chat=[]}
  }else if(!user.out){
   user.out=true
   let left=live(s).length
   if(left<2){s.stage='closed'}
   else{resizeDragon(s,left);if(s.lock===null&&live(s).every(v=>s.answers[v.id]))resolveRound(s,now)}
  }
  return true
 }
 if(s.stage==='room'&&user){
  if(op==='kick'&&!user.id&&Number.isInteger(p.target)&&p.target>0){s.players=s.players.filter(v=>v.id!==p.target);return true}
  if(op==='ready'){user.ready=!!p.ready;return true}
  if(op==='start'&&!user.id){
   if(s.players.length<(s.size===1?1:2)||!s.players.every(v=>v.ready&&(!s.seen?.[v.uid]||now-s.seen[v.uid]<24)))fail(s.size===1?'준비 완료 후 시작해주세요.':'두 명 이상 모두 준비해야 해요.')
   if(s.settings?.game==='zombie')zombie.begin(s,s.pool,now)
   else{
    s.entry={deadline:now+65,ready:{}}
    start(s,s.entry.deadline+3.5)
   }
   return true
  }
 }
 if(op==='answer'&&user&&answer(s,user.id,p.turn,p.index,now))return true
 return before[0]!==s.stage||before[1]!==s.turn||before[2]!==s.lock
}
const check=({data,error})=>{if(error){console.error(error.code,error.message);fail('레이드 정보를 저장하지 못했어요. 다시 시도해주세요.')}return data}
async function secretFor(password,salt=crypto.randomUUID()){
 const enc=new TextEncoder()
 const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits'])
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:enc.encode(salt)},key,256)
 return {salt,value:Array.from(new Uint8Array(bits)).join('.')}
}
function profile(x){return {name:x.name,level:x.level,title:x.title,image:x.image}}
export async function dragon(db,uid,p,rpc){
 const op=p.op,cutoff=new Date(Date.now()-480000).toISOString()
 const catalog=actor=>rpc('battle_room_catalog',{p_actor:actor})
 const person=async()=>profile(await rpc('battle_person',{p_id:uid}))
 const password=String(p.password??'').trim()
 if(password.length>32)fail('비밀번호는 32자까지 입력해주세요.')
 async function blocks(){
  const rows=check(await db.from('battle_blocks').select('actor,target').or('actor.eq.'+uid+',target.eq.'+uid))
  return new Set(rows.map(b=>b.actor===uid?b.target:b.actor))
 }
 if(op==='list'){
  const [books,blocked,rows]=await Promise.all([catalog(uid),blocks(),db.from('dragon_rooms').select('id,stage:state->>stage,title:state->>title,size:state->size,players:state->players,level:state->level,nq:state->N,watch:state->watch,settings:state->settings,locked:state->locked,source:state->>source').gt('updated_at',cutoff).order('updated_at',{ascending:false}).limit(60).then(check)])
  return rows.flatMap(s=>{
   const joined=s.players.some(v=>v.uid===uid&&!v.out),watching=s.watch.includes(uid)
   if(!books.some(b=>b.id===s.source)||s.players.some(v=>blocked.has(v.uid))||!['room','playing'].includes(s.stage))return []
   return [{id:s.id,stage:s.stage,title:s.title,size:s.size,n:live(s).length,level:s.level,N:s.nq,joined,watch:s.watch.length,watching,host:profile(s.players[0]),settings:s.settings,locked:!!s.locked}]
  })
 }
 async function raidDeck(source,school,fromDay,toDay,size,full){
  const rows=[]
  for(let offset=0;full||offset<20000;offset+=1000){
   let q=db.from(school?'school_vocab_words':'words').select('word,meaning').eq(school?'book_id':'word_set_id',source)
   if(!school)q=q.gte('day',fromDay).lte('day',toDay)
   const batch=check(await q.order('id').range(offset,offset+999));rows.push(...batch);if(batch.length<1000)break
  }
  return deck(rows,0,size)
 }
 async function configure(old){
  let {size,level,N,limit,source,fromDay,toDay,mode='engToKor'}=p
  const isZ=old?old.settings.game==='zombie':p.game==='zombie'
  // Keep the 20-round combat baseline independent of actual turns played.
  if(!isZ)N=20
  if(![0,1,2,3].includes(level)||![10,15,20].includes(limit)||!Number.isInteger(size)||size<Math.max(1,old?.players.length||0)||size>8||!['mixed','engToKor','korToEng'].includes(mode))fail('방 설정을 확인해주세요.')
  const book=(await catalog(uid)).find(x=>x.id===source)
  const school=book?.kind==='school'
  if(isZ)zombie.validate(book,fromDay,toDay,N,size)
  const full=!isZ&&level>=2
  if(full&&book){fromDay=book.days[0];toDay=book.days.at(-1)}
  if(school)fromDay=toDay=1
  if(!book||!book.days.includes(fromDay)||!book.days.includes(toDay)||fromDay>toDay)fail('단어장과 Day를 확인해주세요.')
  const title=String(p.title??('드래곤 레이드 · '+book.title)).trim()
  if(!title||title.length>40)fail('방 이름을 1~40자로 입력해주세요.')
  const pool=isZ?null:await raidDeck(source,school,fromDay,toDay,size,full)
  const settings={game:isZ?'zombie':'dragon',level,mode,...(full?{fullRange:true}:{}),...(isZ?{count:N}:{count:0,endless:true}),seconds:limit,source,title:book.title,kind:book.kind,start:fromDay,end:toDay}
  const secret=p.clearPassword?null:password?await secretFor(password):old?.secret
  return {title,source,fromDay,toDay,settings,size,level,N,limit,secret,locked:!!secret,pool}
 }
 if(op==='create'){
  const cfg=await configure(),host=await person()
  const s={...fresh(0,cfg.level,cfg.size,cfg.N,cfg.limit),...cfg,id:crypto.randomUUID(),seen:{[uid]:Date.now()/1000},watchInfo:{}}
  s.players.push({...member(s,uid,host.name),...host})
  return show(await rpc('dragon_save',{rid:s.id,rev:0,doc:s}),uid,Date.now()/1000)
 }
 const joining=op==='join'||op==='watch'
 const who=joining?await person():null
 const blocked=joining?await blocks():null
 for(let i=0;i<9;i++){
  const row=check(await db.from('dragon_rooms').select('state,version').eq('id',p.id).gt('updated_at',cutoff).maybeSingle())
  if(!row)fail('만료된 방이에요.')
  const s=row.state,now=Date.now()/1000
  s.seen??={};s.watchInfo??={}
  const isZ=s.settings?.game==='zombie'
  const user=s.players.find(x=>x.uid===uid)
  if(s.stage==='closed')fail('종료된 방이에요.')
  if(!user&&!s.watch.includes(uid)){
   if(!joining)fail('참여 중인 방이 아니에요.')
   if(s.players.some(v=>blocked.has(v.uid))||!(await catalog(uid)).some(b=>b.id===s.source))fail('입장할 수 없는 방이에요.')
   if(s.secret&&(!password||(await secretFor(password,s.secret.salt)).value!==s.secret.value))fail('비밀번호가 맞지 않아요.')
  }
  if(['ready','start'].includes(op)&&s.settings&&p.expectedSettings&&Object.keys(s.settings).some(k=>s.settings[k]!==p.expectedSettings[k]))fail('방 설정이 변경됐어요. 다시 확인해주세요.')
  const host=user?.id===0
  let changed=false
  if(s.stage==='room'&&host&&(op==='edit'||op==='start')){
   const cfg=op==='edit'?await configure(s):s
   const people=[...s.players.map(x=>x.uid),...s.watch]
   const books=await Promise.all(people.map(async id=>(await catalog(id)).find(b=>b.id===cfg.source)))
   if(!books.every(Boolean))fail('모두에게 배정된 단어장을 선택해주세요.')
   // Upgrade waiting rooms created before full-book raids, without changing live battles.
   if(!isZ&&op==='start'&&s.level>=2){
    const book=books[0],school=book.kind==='school'
    const first=school?1:book.days[0],last=school?1:book.days.at(-1)
    if(first==null||last==null)fail('출제 가능한 단어장이 없어요.')
    if(!s.settings.fullRange||s.fromDay!==first||s.toDay!==last){
     s.pool=await raidDeck(s.source,school,first,last,s.size,true)
     s.fromDay=first;s.toDay=last
     Object.assign(s.settings,{start:first,end:last,fullRange:true})
    }
   }
   if(isZ&&op==='start'){
    const book=(await catalog(uid)).find(x=>x.id===s.source)
    zombie.validate(book,s.fromDay,s.toDay,s.N,s.size)
    const rows=[],school=book.kind==='school'
    for(let offset=0;;offset+=1000){
     let q=db.from(school?'school_vocab_words':'words').select('word,meaning').eq(school?'book_id':'word_set_id',s.source)
     if(!school&&s.N)q=q.gte('day',s.fromDay).lte('day',s.toDay)
     const batch=check(await q.order('id').range(offset,offset+999));rows.push(...batch);if(batch.length<1000)break
    }
    s.pool=zombie.poolOf(rows)
   }
   if(op==='edit'){
    Object.assign(s,cfg);for(const x of s.players)x.ready=x.id===0
    changed=true
   }
  }
  if(op==='kick'){
   if(!host||s.stage!=='room')fail('대기실 방장만 내보낼 수 있어요.')
   if(p.kind==='watcher'){
    const id=s.watch.find(k=>s.watchInfo[k]?.id===p.target&&s.watchInfo[k].visit===p.visit)
    if(!id)fail('관전자가 변경됐어요.')
    s.watch=s.watch.filter(k=>k!==id);delete s.watchInfo[id];changed=true
   }else if(!s.players.some(x=>x.id===p.target&&x.id>0&&x.visit===p.visit))fail('참가자가 변경됐어요.')
  }
  if(op==='chat'&&user&&s.stage==='room'){
   const body=String(p.body??'').trim()
   if(!body||body.length>160)fail('160자 이내로 입력해주세요.')
   s.chat??=[]
   const last=s.chat.at(-1)
   if(last?.sender===user.visit&&now-Date.parse(last.at)/1000<.5)fail('잠시 후 보내주세요.')
   s.chat=[...s.chat.slice(-29),{id:(last?.id||0)+1,sender:user.visit,kind:'text',body,at:new Date().toISOString()}];changed=true
  }
  if(isZ&&op==='answer'&&s.stage==='playing'&&user&&!user.out)s.pool=await zombie.readPool(db,s.id)
  if(!changed)changed=transition(s,uid,who?.name,op,p,now)
  if(joining&&!user){
   const added=s.players.find(x=>x.uid===uid)
   if(added)Object.assign(added,who)
   else if(!s.watchInfo[uid])s.watchInfo[uid]={name:who.name,id:crypto.randomUUID(),visit:crypto.randomUUID()}
  }
  if((s.stage==='room'||s.stage==='playing'&&s.watch.length)&&(changed||(s.stage==='room'||s.watch.includes(uid))&&now-(s.seen[uid]||0)>8)){
   s.seen[uid]=now;changed=true
   for(const k of s.watch)if(s.seen[k]&&now-s.seen[k]>35)s.watch=s.watch.filter(id=>id!==k)
   for(const k of Object.keys(s.seen))if(!s.watch.includes(k)&&!s.players.some(x=>x.uid===k)){delete s.seen[k];delete s.watchInfo[k]}
  }
  const cards=s.pool
  if(isZ)delete s.pool
  if(changed){
   const saved=isZ&&(s.stage==='result'||op==='start'&&s.stage==='playing'&&cards)?await rpc('zombie_save',{rid:p.id,rev:row.version,doc:s,deck:s.stage==='result'?null:cards}):await rpc('dragon_save',{rid:p.id,rev:row.version,doc:s})
   if(!saved)continue
   if(op==='leave')return {left:true}
   return show(saved,uid,Date.now()/1000)
  }
  return show(s,uid,now)
 }
 fail('응답이 몰렸어요. 다시 눌러주세요.')
}

export {deck,transition,show,member,fresh,raidHP}
