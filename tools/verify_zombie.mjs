import assert from 'node:assert/strict'
import {validate,poolOf,begin,step,view} from '../supabase/functions/word-battle/zombie.mjs'
import {show,fresh,member} from '../supabase/functions/word-battle/dragon.mjs'
for(const n of [70,42,46]){
 const book={days:Array.from({length:n},(_,i)=>i+1)}
 validate(book,1,n,0,4)
 for(const [a,b] of [[2,n],[1,n-1],[3,7]])assert.throws(()=>validate(book,a,b,0,4),/전체/)
 assert.throws(()=>validate(book,1,4,5,4),/최소/)
 assert.throws(()=>validate(book,1,n,0,5))
 for(const num of [3,5,7])validate(book,2,6,num,4)
}
const pool=poolOf(Array.from({length:70},(_,i)=>({word:'word'+i,meaning:'단어'+i})))
for(const N of [3,5,7,0]){
 const s={...fresh(0,1,4,N,10),settings:{game:'zombie',mode:'mixed'}}
 for(let j=0;j<4;j++)s.players.push(member(s,String(j),'test'+j))
 s.watch=['watch'];begin(s,pool,0)
 const act=(p,op,arg)=>step(s,p,op,{wave:s.z.w,...arg},now,pool)
 let now=4,checks=0
 const seenKinds=new Set()
 for(;now<1000&&s.stage==='playing';now+=.5){
  act(null,'poll',{})
  if(s.stage==='result')break
  assert(!view(s,'watch').q)
  assert.equal(new Set(s.players.map(p=>p.card[1][0])).size,4)
  if(s.z.phase==='rest'){
   for(const p of s.players)if(p.pick==null){
    assert.equal(new Set(p.offer).size,3)
    assert.equal(p.offer[0]>=6,s.z.cleared%5===0)
    act(p,'pick',{skill:p.offer[0]})
    act(p,'pick',{skill:p.offer[1]})
    assert.equal(p.skills.length,s.z.cleared)
   }
   continue
  }
  if(!N&&s.z.w>=20)continue
  for(const p of s.players){
   if(!s.z.rem)break
   for(const b of s.z.B)seenKinds.add(b.k)
   const v=show(s,p.uid,now)
   assert.equal(v.q.length,5);assert.equal(v.next.length,5)
   assert(!v.pool&&!v.players.some(x=>x.uid||x.card||x.next||x.queue||x.offer))
   const arg={turn:p.n,index:p.card[1][5]}
   act(p,'answer',arg);act(p,'answer',arg)
   assert.equal(p.n,arg.turn+1)
   assert.deepEqual(view(s,p.uid).q,v.next)
   checks++
  }
 }
 assert.equal(s.stage,'result');assert.equal(s.win,N!==0)
 assert.equal(s.z.cleared,N||20)
 assert(seenKinds.has(4))
 console.log('PASS',N||'endless',s.z.cleared,checks)
}

// Four devices can submit different open turns while the last enemy dies.
for(const N of [0,3]){
 const s={...fresh(0,1,4,N,10),settings:{game:'zombie',mode:'mixed'}}
 for(let i=0;i<4;i++)s.players.push(member(s,String(i),'P'+i))
 begin(s,pool,0)
 const [last,peer,wrong,late]=s.players
 const reply=(p,at,index=p.card[1][5],turn=p.n,wave=0)=>step(s,p,'answer',{turn,index,wave},s.start+at,pool)
 let at=.4
 while(s.z.rem){
  assert(at<12)
  reply(last,at);at+=.35
 }
 const {clear,kills,mana,ult,hp}=s.z
 const lastN=last.n
 reply(last,clear+.2)
 assert.equal(last.n,lastN)
 reply(peer,clear+.25,peer.card[1][5],0,1)
 assert.equal(peer.n,0)
 const next=peer.next,answer=peer.card[1][5]
 reply(peer,clear+.32)
 reply(peer,clear+.35,answer,0)
 reply(peer,clear+.65)
 assert.deepEqual([peer.g,peer.n,peer.card],[1,1,next])
 reply(wrong,clear+.72,(wrong.card[1][5]+1)%4)
 assert.deepEqual([wrong.g,wrong.n],[0,1])
 reply(late,clear+.85)
 assert.equal(late.n,0)
 assert.deepEqual([s.z.kills,s.z.mana,s.z.ult,s.z.hp,s.z.rem],[kills,mana,ult,hp,0])
 step(s,null,'poll',{},s.start+clear+2.1,pool)
 assert.equal(s.z.phase,'rest')
 assert.equal(s.z.cleared,1)
}
console.log('PASS concurrent final attacks, stale turns, score-only grace, expiry')
