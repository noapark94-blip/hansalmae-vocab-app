import {label,wrong} from '../_shared/quiz.mjs'
const fail=m=>{throw Error(m)}, live=s=>s.players.filter(x=>!x.out)
function shuffle(a){
 a=a.slice()
 for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a
}
export function validate(book,start,end,N,size){
 if(!book||![0,3,5,7].includes(N)||size<1||size>4)fail('좀비 디펜스 설정을 확인해주세요.')
 const days=book.days
 if(!days.length||!days.includes(start)||!days.includes(end))fail('단어장 범위를 확인해주세요.')
 if(!N&&(start!==days[0]||end!==days.at(-1)))fail('무한 웨이브는 단어장 하나의 전체 범위로만 시작할 수 있어요.')
 if(N&&days.filter(d=>d>=start&&d<=end).length<5)fail('일반 웨이브는 최소 5일치를 선택해주세요.')
}
export function poolOf(rows){
 const uniq=[]
 for(let r of rows){
 const word=label(r.word).trim()
 const meaning=label(r.meaning).trim().replace(/\s+/g,' ')
 if(word&&meaning&&!/^(?:명|동|형|부|접|전|대|감|조|명사|동사|형용사|부사)[.]?$/.test(meaning))uniq.push({word,meaning})
 }
 const pool=shuffle(uniq)
 if(new Set(pool.map(x=>x.word.toLowerCase())).size<10||new Set(pool.map(x=>x.meaning)).size<4)fail('서로 다른 단어와 뜻이 더 필요해요.')
 return pool
}
const cache=new Map()
export async function readPool(db,id){
 if(cache.has(id))return cache.get(id)
 const {data,error}=await db.from('zombie_pools').select('cards').eq('id',id).single()
 if(error||!data)fail('단어장을 읽을 수 없어요. 다시 시도해주세요.')
 if(cache.size>=8)cache.delete(cache.keys().next().value)
 cache.set(id,data.cards);return data.cards
}
function deal(s,p,pool){
 const used=new Set(live(s).flatMap(v=>[v.card?.[0],v.next?.[0]]))
 const rev=s.settings.mode==='korToEng'||(s.settings.mode==='mixed'&&p.serial%2===1)
 const unavailable=new Set([...used].filter(j=>j!=null).map(j=>pool[j].word.toLowerCase()))
 for(const card of p.ahead||[])unavailable.add(pool[card[0]].word.toLowerCase())
 let k,blocked=[]
 for(let i=0;i<pool.length*2;i++){
 if(!p.left&&!p.queue.length&&blocked.length)break
 if(!p.left&&!p.queue.length){
 p.left=pool.length;p.cursor=Math.floor(Math.random()*pool.length);p.queue=shuffle(p.misses);p.skip=p.misses;p.misses=[]
 }
 let j
 if(p.queue.length)j=p.queue.shift()
 else{j=p.cursor;p.cursor=(p.cursor+1)%pool.length;p.left--;if(p.skip.includes(j))continue}
 if(unavailable.has(pool[j].word.toLowerCase())||live(s).some(v=>[v.card,v.next].some(c=>c&&c[1][0]===(rev?pool[j].meaning:pool[j].word)))){blocked.push(j);continue}
 k=j;break
 }
 p.queue.push(...blocked)
 if(k==null)k=pool.findIndex(r=>!unavailable.has(r.word.toLowerCase()))
 let row=pool[k],target=rev?row.word:row.meaning
 const opts=shuffle([target,...wrong(row,pool,rev?'korToEng':'engToKor',shuffle)])
 if(opts.length!==4)fail('단어장에 서로 다른 뜻이 부족해요.')
 p.serial++
 return [k,[rev?row.meaning:row.word,...opts,opts.indexOf(target)],rev,[Math.random(),Math.random()]]
}
const emit=(z,type,data={})=>z.ev.push({time:z.time,type,...data})
function wave(s){
 let z=s.z,w=z.w,n=live(s).length
 let pool=w<1?'0':w<2?'0001':w<3?'0000102':w<5?'00001023':w<10?'0000010122356':'0001010223563'
 z.solo=s.size===1
 const tier=s.level
 z.bossScale=[1,1.1,1.3,1.6][tier]
 z.blastDamage=[10,15,18,22][tier]
 z.mistDamage=[8,16,20,24][tier]
 z.castSeconds=[1.8,1.2,1,.8][tier]
 const base=z.solo?5+2*w:Math.round((10+2*w)*n/4)
 const mult=z.solo?(w>=3?.8:1):n===3?1.15:n===4?1.25:1
 z.types=Array.from({length:Math.round(base*mult)},()=>Number(pool[Math.floor(Math.random()*pool.length)]))
 // Introduce each special enemy once before mixing them in later waves.
 if(w===3)z.types[Math.floor(z.types.length/2)]=5
 if(w===4)z.types[1]=6
 if(w>=5&&s.N===0){
  const chance=Math.min(.14,(w-4)*.007)
  for(let i=0;i<z.types.length;i++)if(!z.types[i]&&Math.random()<chance)z.types[i]=5
 }
 if(w%5===4||s.N===w+1){z.types.push(4);if(w===14)z.types.push(4)}
 z.speed=(z.solo?.8:1)*(1+.09*w)*[.82,1,1.14,1.3][s.level]
 z.gap=(z.solo?.96:1)*Math.max(1.2,3.1-.12*w)/[.85,1,1.1,1.2][s.level]
 // Pace each group separately. Keep adjacent four-player groups from overlapping.
 const pace=[
  [1.5,1.01,.94,.82],
  [1.12,.74,.56,.48],
  [1.10,.60,.60,.54],
  [1.1,.64,.62,.59]
 ][n-1][tier]
 z.gap=Math.max(.22*(n-1)+.21,z.gap*pace)
 z.phase='fight';z.begin=z.time;z.sent=0;z.total=z.types.length;z.rem=z.total;z.B=[];z.bossMax=z.bossHp=0;z.n=n;z.clear=null
 for(let v of s.players){v.pick=null;v.offer=[]}
}
export function begin(s,pool,now){
 s.stage='playing';s.start=now+3.5
 // Party combat is frozen until every active player renders a playable scene.
 if(s.players.length>1||s.settings?.game==='zombie'){
  s.entry={deadline:now+65,ready:{}}
  s.start=s.entry.deadline+3.5
 }
 s.z={w:0,time:0,hp:100,mana:0,ult:0,kills:0,cleared:0,freeze:-1,buff:-1,ev:[],id:0}
 for(let [i,p] of s.players.entries()){
 Object.assign(p,{i,n:0,g:0,combo:0,at:-10,skills:[],cursor:Math.floor(pool.length*i/s.players.length),left:pool.length,serial:0,queue:[],misses:[],skip:[]})
 p.card=deal(s,p,pool);p.next=deal(s,p,pool)
 }
 for(const p of s.players)preload(s,p,pool)
 wave(s)
}
function spawn(z,k){
 let life=[1,1,2,3,z.solo?5+Math.floor(z.w/5)*2:Math.max(3,Math.round((z.w<9?10:z.w<14?18:z.w<19?14:26+Math.floor((z.w-19)/5)*3)*z.n/4)),1,2][k]
 if(k===4)life=Math.round(life*(z.bossScale??1))
 let lane=k===4?(z.w===14?(z.bossMax?3:1):2):[1,3,0,4,2][z.id%5]
 z.B.push({k,id:z.id++,lane,h:life,m:life,d:0,walk:0,slow:0,hit:-4,next:z.time+3.4})
 if(k===4){z.bossMax+=life;z.bossHp+=life;emit(z,'boss')}
}
function target(z){
 let best
 for(const b of z.B)if(b.h&&(!best||b.d>best.d||b.d===best.d&&b.h<best.h))best=b
 return best
}
function strike(z,b,p,num=1,fx='shot'){
 if(!b?.h)return
 num=Math.min(num,b.h);b.h-=num;b.hit=z.time
 if(b.k===4)z.bossHp-=num
 if(!b.h&&b.k===6&&b.nearCast&&!b.calls)emit(z,'interrupt',{id:b.id})
 emit(z,fx,{left:b.h,i:p?.i??-1,id:b.id,num,k:b.k,dead:!b.h})
 if(!b.h){
  b.dead=z.time;z.rem--;z.kills++
  if(b.k===5){
   // Consume the source before visiting neighbours so chains cannot hit it twice.
   for(const other of z.B)if(other.h&&Math.abs(other.lane-b.lane)<=1&&Math.abs(other.d-b.d)<=.24)
    strike(z,other,p,1,'blast')
  }
 }
}
// Keep previews in the private room state. The answer key never goes to the client.
function preload(s,p,pool){
 p.ahead??=[]
 while(p.ahead.length<2)p.ahead.push(deal(s,p,pool))
}
function answer(s,p,index,pool,scoreOnly=false){
 const [extra,splash]=p.card[3]??[Math.random(),Math.random()]
 const z=s.z,b=target(z),ok=p.card[1][5]===index
 p.n++;p.at=z.time;p.sel=index;p.ok=ok
 p.previous=ok?null:p.card[1]
 if(!ok&&!p.misses.includes(p.card[0]))p.misses.push(p.card[0])
 p.card=p.next;p.next=p.ahead?.shift()??deal(s,p,pool);preload(s,p,pool)
 if(!ok){p.combo=0;emit(z,'wrong',{i:p.i});return}
 p.good=++p.g;p.combo++
 if(scoreOnly)return
 const has=k=>p.skills.filter(j=>j===k).length
 if(has(6)&&p.g%3===0)strike(z,z.B.find(x=>x!==b&&x.h),p,2*has(6))
 if(has(7)&&p.g%4===0)z.hp=Math.min(100,z.hp+3*has(7))
 if(has(8)&&p.g%4===0)z.freeze=z.time+1.2*has(8)
 if(has(1)){b.slow=z.time+1+has(1);if(has(1)>=3)for(let x of z.B)x.slow=z.time+1.6}
 strike(z,b,p,1+([3,4].includes(b.k)?has(4):0))
 if(has(3)&&p.g%5===0)z.hp=Math.min(100,z.hp+2*has(3))
 if(extra<.15*has(0))strike(z,target(z),p,has(0)>=3?2:1)
 if(splash<.24*has(2))strike(z,z.B.find(x=>x.h&&Math.abs(x.lane-b.lane)<2&&x!==b),p)
 let combo=p.combo%10||10
 if([3,5,7,10].includes(combo)){
 emit(z,'combo',{i:p.i,combo})
 for(let j=0;j<({3:1,5:2,7:3,10:5})[combo];j++)strike(z,target(z),p)
 }
 z.mana+=(6+has(5))*(z.solo?2:1)
 if(z.mana>=100){
 z.mana-=100;let kind=z.ult++%4;emit(z,'ult',{kind})
 if(!kind)z.freeze=z.time+4
 if(kind===1)for(let x of z.B)strike(z,x,null,1,'storm')
 if(kind===2)z.hp=Math.min(100,z.hp+15)
 if(kind===3)z.buff=z.time+3
 }
}
function finish(s){
 s.stage='result';s.finish=s.start+s.z.time;s.win=s.N>0&&s.z.cleared===s.N;s.hp=s.z.hp
}
function pick(p,k){p.pick=k;p.skills.push(k)}
export function step(s,user,op,arg,now,pool){
 if(s.entry){
  const {deadline,ready}=s.entry
  if(now>=deadline){s.stage='closed';s.entryCancelled=true;delete s.entry;return true}
  if(op!=='poll'||!user||user.out||arg.screenReady!==true)return false
  if(ready[user.id]!=null&&now-ready[user.id]<2)return false
  ready[user.id]=now
  if(live(s).every(p=>ready[p.id]!=null&&now-ready[p.id]<=10)){
   delete s.entry;s.start=now+3.5
  }
  return true
 }
 const z=s.z,old=z.time,end=Math.min(old+60,now-s.start)
 if(end<0)return false
 let dirty=false
 while(z.time<end){
 let dt=Math.min(.05,end-z.time),prev=z.time
 z.time=Math.min(end,z.time+dt)
 let a=z.time-z.begin
 if(z.phase==='rest'){
 if(a>=5){
 for(let v of live(s))if(v.pick==null)pick(v,v.offer[0])
 z.w++;wave(s);dirty=true
 }
 continue
 }
 if(z.sent<z.types.length&&a>=Math.floor(z.sent/z.n)*z.gap+z.sent%z.n*.22)spawn(z,z.types[z.sent++])
 for(let b of z.B.slice()){
 if(!b.h)continue
 let move=dt*z.speed*(z.time<z.freeze?0:z.time<b.slow?.5:1)
 b.walk+=move;b.d=Math.min(1,b.d+move/[6.1,3.9,6.8,7.2,8,4.9,7][b.k])
 if(b.k===5||b.k===4||b.k===6){
  if(z.time<z.freeze){
   b.next+=dt
   for(const key of ['fuse','gas','vent'])if(b[key]!=null)b[key]+=dt
   continue
  }
  if(b.k===6&&!b.calls){
   // Only one summon per caster, triggered at close range. It never counts down at range.
   if(!b.nearCast){
    if(b.d<.82)continue
    b.nearCast=true;b.next=z.time+(z.castSeconds??1.2);dirty=true
   }
   if(z.time>=b.next){
    spawn(z,0);const minion=z.B.at(-1)
    minion.lane=b.lane<2?b.lane+1:b.lane-1
    minion.d=.28;minion.raised=z.time
    minion.reinforcement=true
    z.total++;z.rem++;b.calls=1;b.next=z.time+1.8
    emit(z,'summon',{id:b.id,child:minion.id,near:true});dirty=true
   }
   continue
  }
  if(b.k===5){
   if(b.d<1)continue
   if(b.fuse==null){b.fuse=z.time+.8;dirty=true}
   if(z.time+1e-7<b.fuse)continue
   b.h=0;b.dead=z.time;b.exploded=true;z.rem--
   const damage=z.blastDamage??15
   z.hp=Math.max(0,z.hp-damage);emit(z,'hurt',{n:damage,id:b.id});dirty=true
   if(!z.hp){finish(s);return true}
   continue
  }
  if(b.k===4){
   if(b.d<.82)continue
   if(b.gas==null&&z.time>=(b.vent||0)){
    b.gas=z.time+1.5;b.ticks=0;dirty=true
   }
   if(b.gas!=null&&z.time+1e-7>=b.gas+(b.ticks+1)*.5){
    // Integer ticks preserve exact damage, including 20% over eight ticks.
    const rate=(z.mistDamage??16)/8
    const damage=Math.floor((b.ticks+1)*rate)-Math.floor(b.ticks*rate)
    b.ticks++;z.hp=Math.max(0,z.hp-damage);emit(z,'poison',{id:b.id,n:damage});dirty=true
    if(!z.hp){finish(s);return true}
    if(b.ticks===8){b.vent=z.time+Math.max(1,3-(s.N?0:z.w*.06));delete b.gas}
   }
   continue
  }
 }
 if(b.d>=1&&z.time>=b.next){
  const n=[5,4,6,10,0,0,2][b.k]
  z.hp=Math.max(0,z.hp-n);emit(z,'hurt',{n,id:b.id});b.next=z.time+1.8;dirty=true
  if(!z.hp){finish(s);return true}
 }
 }
 if(z.time<z.buff&&Math.floor(z.time)>Math.floor(prev))for(let x of z.B)strike(z,x,null,1,'fire')
 z.B=z.B.filter(b=>b.h||z.time-b.dead<1.2)
 if(!z.rem){
 z.clear??=z.time
 if(z.time-z.clear>=2){
 z.cleared=z.w+1
 if(s.N===z.cleared){finish(s);return true}
 if(z.solo)z.hp=Math.min(100,z.hp+10)
 z.phase='rest';z.begin=z.time;dirty=true
 for(let v of s.players)v.offer=shuffle(z.cleared%5?[0,1,2,3,4,5]:[6,7,8]).slice(0,3)
 }
 }
 }
 z.ev=z.ev.filter(e=>z.time-e.time<2)
 if(user&&!user.out&&arg.wave===z.w){
 if(op==='pick'&&z.phase==='rest'&&user.pick==null&&user.offer.includes(arg.skill)){pick(user,arg.skill);dirty=true}
 if(op==='answer'&&arg.turn===user.n&&Number.isInteger(arg.index)&&arg.index>=0&&arg.index<4&&z.phase==='fight'&&z.time-user.at>=(user.ok?.12:z.solo?1:2)){
 // A concurrent answer can arrive after the last kill. Grade the open
 // turn once, without another attack, charge, heal or extra kill.
 if(z.rem===0){
  if(z.clear!=null&&z.time>=z.clear&&z.time-z.clear<=.8&&user.at<z.clear){
   answer(s,user,arg.index,pool,true);dirty=true
  }
 }else{
 if(!target(z)&&z.sent<z.types.length)spawn(z,z.types[z.sent++])
 if(target(z)){
  answer(s,user,arg.index,pool);dirty=true
  if(z.rem===0)z.clear=z.time
 }
 }
 }
 }
 return dirty||z.time-old>5
}
export function view(s,uid){
 const me=s.players.find(v=>v.uid===uid),z=s.z
 if(!z)return {}
 const {types,...combat}=z
 // Only the player gets their own attack rolls, independent of the answer.
 const rolls=me?[me.card,me.next,...(me.ahead||[])].map(c=>c?.[3]??null):[]
 return {z:combat,rolls,offer:me?.offer||[],q:me?.card[1].slice(0,5),next:me?.next[1].slice(0,5),ahead:me?.ahead?.map(c=>c[1].slice(0,5))||[],reverse:me?.card[2],previous:me?.previous,record:me?.record||0,badges:me?.badges||[]}
}
