import assert from 'node:assert/strict'
import {begin,step,poolOf} from '../supabase/functions/word-battle/zombie.mjs'
const pool=poolOf(Array.from({length:80},(_,i)=>({word:'word'+i,meaning:'뜻'+i})))
for(const size of [1,2,3,4])for(const level of [0,1,2,3]){
 function battle(type){
  const players=Array.from({length:size},(_,id)=>({id}))
  const s={N:5,level,size,settings:{mode:'engToKor'},players}
  begin(s,pool,0)
  if(size>1)for(const p of players)step(s,p,'poll',{screenReady:true},1,pool)
  const z=s.z
  assert(!s.entry)
  assert.equal(z.types.length,[5,5,9,13][size-1])
  const go=t=>step(s,null,'poll',{},s.start+t,pool)
  Object.assign(z,{types:[type],rem:1,total:1,speed:0})
  go(.1)
  const b=z.B[0]
  return {s,z,b,go}
 }
 {
  const {z,b,go}=battle(4)
  assert.equal(b.m,Math.round([5,5,8,10][size-1]*[1,1.1,1.3,1.6][level]))
  b.d=.82;go(.2);go(b.gas+.49);assert.equal(z.hp,100)
  go(b.gas+4.01);assert.equal(b.ticks,8);assert.equal(z.hp,100-[8,16,20,24][level])
 }
 {
  const {z,b,go}=battle(5)
  b.d=1;go(.2);go(b.fuse-.01);assert.equal(z.hp,100)
  go(b.fuse+.01);assert.equal(z.hp,100-[10,15,18,22][level]);assert.equal(z.rem,0)
 }
 for(const stop of [true,false]){
  const {z,b,go,s}=battle(6)
  b.d=.819;go(6);assert.equal(z.total,1);assert(!b.nearCast)
  b.d=.82;go(6.05)
  assert(Math.abs(b.next-6.05-[1.8,1.2,1,.8][level])<1e-6)
  go(b.next-.1);assert.equal(z.total,1)
  if(stop){
   b.h=1
   const p=s.players[0]
   step(s,p,'answer',{turn:0,wave:0,index:p.card[1][5]},s.start+b.next-.05,pool)
  }
  go(stop?8.1:14)
  assert.equal(z.total,stop?1:2)
  if(!stop){assert.equal(z.B[1].k,0);assert(z.B[1].d<b.d)}
 }
}
console.log('PASS Zombie Defense: 4 party sizes × 4 difficulty tiers')
