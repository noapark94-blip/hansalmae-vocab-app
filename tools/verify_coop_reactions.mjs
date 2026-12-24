import {fresh,member,transition,show} from '../supabase/functions/word-battle/dragon.mjs'
import {poolOf} from '../supabase/functions/word-battle/zombie.mjs'
import assert from 'node:assert/strict'
const sample={word:'screen',meaning:'명 1. 화면, 스크린 2. 영화 3. 가리개, 칸막이\n동 1. 상영하다 2. 검사하다 3. 가리다, 차단하다'}
const pool=poolOf([sample,{word:'bad',meaning:'동'},...Array.from({length:24},(_,i)=>({word:'word'+i,meaning:'뜻'+i}))])
assert.equal(pool.find(r=>r.word==='screen').meaning,sample.meaning.replace('\n',' '))
assert(!pool.some(r=>r.word==='bad'))
for(const game of ['dragon','zombie']){
 const s={...fresh(0,1,3,game==='dragon'?20:3,10),pool,settings:{game,mode:'engToKor'}}
 for(let i=0;i<3;i++)s.players.push({...member(s,'u'+i,'p'+i),ready:true})
 s.watch=['watch']
 const react=(who,body,t)=>transition(s,who,'','reaction',{body},t)
 transition(s,'u0','','start',{},100)
 assert.equal(react('u0','👏',100),false)
 for(let i=0;i<3;i++)transition(s,'u'+i,'','poll',{screenReady:true},101)
 const before=structuredClone(s)
 let t=106
 for(const body of ['👏','😄','😭','🔥','😛']){
  assert.equal(react('u0',body,t),true)
  assert.equal(react('u0','🔥',t+.3),false)
  for(const id of ['u1','u2','watch'])assert.equal(show(s,id,t+.5).reactions[0].body,body)
  t+=3
 }
 assert.equal(react('watch','🔥',t),false)
 assert.equal(react('u0','hello',t),false)
 delete s.reactions;assert.deepEqual(s,before)
 console.log(game,'PASS')
}
