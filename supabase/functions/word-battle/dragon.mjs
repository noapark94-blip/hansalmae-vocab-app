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
 const need=!s.mode&&phase<=.7&&n>=2?Math.ceil(2*n/3):0
 const times=alive.map(p=>s.answers[p.id]).filter(a=>a?.ok).map(a=>a.when).sort((a,b)=>a-b)
 return {need,times,blocked:need>0&&times.length>=need,...plan(s.level,phase,s.turn)}
}
function raidHP(level,N,n){
 // HP per player per question, columns are 2 to 8 players.
 const per=[
 [53,53,52,50,51,50,49],
 [74,75,74,72,72,71,70],
 [94,97,97,96,95,94,93],
 [119,122,125,126,125,125,125]
 ][level][n-2]
 return (per+(N===10?0:N===30&&(level===1||level===2)?2:1))*N*n
}
function raidExtra(n){return [0,0,25,55,100,140,180,225,270][n]||0}
function raidLoss(level,N,n,good,phase){
 const scale=[.62,.94,1.26,1.60][level]*10/N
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
 const newTotal=raidHP(s.level,s.N,left)
 s.boss=s.boss>0?Math.max(1,Math.round(newTotal*s.boss/s.total)):0
 s.total=newTotal
}
function live(s){return s.players.filter(a=>!a.out)}
function start(s,now){
 s.start=now;s.stage='playing';s.turn=s.log.length;s.lock=null;s.answers={};deal(s)
 let num=live(s).length
 if(!s.turn)s.total=s.boss=raidHP(s.level,s.N,num)
}
function answer(s,id,k,i,now){
 if(now<s.start||s.stage!=='playing'||s.lock!==null||k!==s.turn||s.answers[id]||!live(s).some(p=>p.id===id)||i<0||i>3||!Number.isInteger(i)||now>=s.start+s.limit)return false
 s.answers[id]={i,when:now,ok:s.cards[id][5]===i}
 if(live(s).every(p=>s.answers[p.id]))resolveRound(s,now)
 return true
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
 p.good++;let v=p.streak%5,damage=v===0?200:v===3?150:100
 a.streaks.push([p.id,p.streak]);a.hit+=damage
 a.shots.push({id:p.id,target:-1})
 }
 let final=a.phase<=.15,blocked=a.guard.blocked
 let available=s.boss
 if(final&&!blocked)a.hit=Math.floor(a.hit/2)
 a.extra=all?Math.min(raidExtra(n),available):0
 a.hit=Math.min(a.hit,available-a.extra)
 s.boss-=a.hit+a.extra
 if(s.boss&&!all&&!blocked)a.loss=Math.min(s.hp,raidLoss(s.level,s.N,n,good,a.phase))
 if(a.loss&&['combo','inferno'].includes(a.guard.kind))a.loss=Math.min(s.hp,Math.ceil(a.loss*1.15))
 a.combo=a.guard.kind==='combo'&&!all&&s.boss>0
 a.blocked=blocked
 s.hp=Math.max(0,s.hp+a.heal-a.loss)
 let left=live(s).length
 if(left<n){
 if(s.mode)s.army=s.army.slice(0,Math.ceil(s.army.length*left/n))
 else if(left>=2){resizeDragon(s,left)}
 }
 a.after=s.hp;a.afterBoss=s.boss;a.remaining=s.army.length
 s.lock=Math.max(now+.4,s.start+1.45);s.log.push(a)
 s.end=s.hp===0||left<2||(!s.mode&&s.boss===0)||s.turn+1===s.N
 if(s.end)s.win=s.hp>0&&left>=2&&(s.mode===1||s.boss===0)
}
function advance(s,now){
 if(s.stage!=='playing')return
 if(s.lock===null&&now>=s.start+s.limit)resolveRound(s,now)
 if(s.lock!==null&&now>=s.lock+(s.mode?3:s.log.at(-1)?.combo?4.5+3.35/.91:4.5)){
 if(s.end)s.stage='result',s.finish=now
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
 }).slice(0,Math.max(40,N*size))
 if(pool.length<Math.max(N,size+3))fail('서로 다른 단어가 부족해요. Day 범위를 늘리거나 문제 수를 줄여주세요.')
 return pool
}
function deal(s){
 if(!s.turn)shuffle(s.players).forEach((p,i)=>p.offset=Math.floor(i*s.pool.length/s.players.length))
 let words=live(s).map(p=>[p.id,s.pool[(p.offset+s.turn)%s.pool.length]])
 let skip=new Set(words.map(([,x])=>x.meaning)),others=s.pool.filter(x=>!skip.has(x.meaning))
 s.cards={}
 for(const [id,row] of words){
  let opts=shuffle([row.meaning,...wrong(row,others,'engToKor',shuffle)])
  if(opts.length!==4)fail('다른 뜻이 있는 단어장을 선택해주세요.')
  s.cards[id]=[row.word,...opts,opts.indexOf(row.meaning)]
 }
}
function member(s,uid,name){
 let id=0
 while(s.players.some(p=>p.id===id))id++
 return {uid,id,name,ready:id===0,good:0,streak:0,idle:0}
}
function show(s,uid,now){
 const {pool,cards,watch,players,answers,...state}=s
 const me=players.find(p=>p.uid===uid)?.id??-1
 if(me<0&&!watch.includes(uid))fail('참여 중인 방이 아니에요.')
 const q=cards?.[me]
 const locked=s.lock!=null
 return {...state,me,serverTime:now,watch:Array(watch.length).fill(-1),
  players:players.map(({uid,offset,...p})=>p),
  q:q&&now>=s.start?q.slice(0,locked?6:5):null,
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
 const before=[s.stage,s.turn,s.lock]
 advance(s,now)
 if(s.stage==='result')return before[0]!==s.stage
 if(op==='leave'){
  if(watch)s.watch=s.watch.filter(x=>x!==uid)
  else if(s.stage==='room'){
   if(!user.id)s.stage='closed'
   else s.players=s.players.filter(v=>v!==user)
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
  if(op==='ready'&&user.id){user.ready=!!p.ready;return true}
  if(op==='start'&&!user.id){
   if(s.players.length<2||!s.players.every(v=>v.ready))fail('두 명 이상 모두 준비해야 해요.')
   start(s,now+3.5);return true
  }
 }
 if(op==='answer'&&user&&answer(s,user.id,p.turn,p.index,now))return true
 return before[0]!==s.stage||before[1]!==s.turn||before[2]!==s.lock
}
const check=({data,error})=>{if(error){console.error(error.code,error.message);fail('레이드 정보를 저장하지 못했어요. 다시 시도해주세요.')}return data}
export async function dragon(db,uid,p,rpc){
 let op=p.op
 const cutoff=new Date(Date.now()-480000).toISOString()
 const name=async()=>String(check(await db.from('profiles').select('display_name').eq('id',uid).single()).display_name||'병아리').slice(0,8)
 if(op==='list'){
  const rows=check(await db.from('dragon_rooms').select('id,stage:state->>stage,title:state->>title,size:state->size,players:state->players,level:state->level,nq:state->N,watch:state->watch').gt('updated_at',cutoff).order('updated_at',{ascending:false}).limit(60))
  return rows.flatMap(s=>{const id=s.id;
   const joined=s.players.some(v=>v.uid===uid&&!v.out)||s.watch.includes(uid)
   if(s.stage==='closed'||(s.stage==='result'&&!joined))return []
   return [{id,stage:s.stage,title:s.title,size:s.size,n:live(s).length,level:s.level,N:s.nq,joined,watch:s.watch.length}]
  })
 }
 if(op==='create'){
  const {size,level,N,limit,source,fromDay,toDay}=p
  if(![0,1,2,3].includes(level)||![10,20,30].includes(N)||![10,15,20].includes(limit)||!Number.isInteger(size)||size<2||size>8)fail('방 설정을 확인해주세요.')
  const book=(await rpc('battle_room_catalog',{p_actor:uid})).find(x=>x.id===source&&x.kind==='standard')
  if(!book||!book.days.includes(fromDay)||!book.days.includes(toDay)||fromDay>toDay)fail('단어장과 Day를 확인해주세요.')
  const rows=[];for(let offset=0;offset<20000;offset+=1000){const batch=check(await db.from('words').select('word,meaning').eq('word_set_id',source).gte('day',fromDay).lte('day',toDay).order('id').range(offset,offset+999));rows.push(...batch);if(batch.length<1000)break}
  const host=await name(),s={...fresh(0,level,size,N,limit),id:crypto.randomUUID(),title:host+' · '+book.title.replace(/DB$/,'')+' Day '+fromDay+'–'+toDay,source,fromDay,toDay,pool:deck(rows,N,size)}
  s.players.push(member(s,uid,host))
  return show(await rpc('dragon_save',{rid:s.id,rev:0,doc:s}),uid,Date.now()/1000)
 }
 const nickname=op==='join'?await name():''
 for(let i=0;i<9;i++){
  const row=check(await db.from('dragon_rooms').select('state,version').eq('id',p.id).gt('updated_at',cutoff).maybeSingle())
  if(!row)fail('만료된 방이에요.')
  const s=row.state,now=Date.now()/1000
  if(transition(s,uid,nickname,op,p,now)){
   const saved=await rpc('dragon_save',{rid:p.id,rev:row.version,doc:s})
   if(!saved)continue
   if(op==='leave')return {left:true}
   return show(saved,uid,Date.now()/1000)
  }
  return show(s,uid,now)
 }
 fail('응답이 몰렸어요. 다시 눌러주세요.')
}
export {deck,transition,show,member,fresh,raidHP}
