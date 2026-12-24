import assert from 'node:assert/strict'
import {fresh,member,transition,deck,show,raidHP} from '../supabase/functions/word-battle/dragon.mjs'
function run(n,level,pattern){
 const s={...fresh(0,level,n,20,10),settings:{game:'dragon',endless:true,count:0,mode:'mixed'},pool:deck(Array.from({length:11},(_,i)=>({word:'test'+i,meaning:'의미'+i})),0,n)}
 for(let i=0;i<n;i++)s.players.push({...member(s,'u'+i,'p'+i),ready:true})
 const act=(i,op,t,p={})=>transition(s,'u'+i,'',op,p,t)
 act(0,'start',100)
 for(let i=0;i<n;i++)act(i,'poll',101,{screenReady:true})
 assert(!s.entry);assert.equal(s.total,n===1?[1400,2000,2500,3100][level]:Math.round(raidHP(level,20,n)*1.32))
 while(s.stage==='playing'){
  assert(s.turn<120)
  assert.equal(new Set(Object.values(s.cards).map(x=>x[0])).size,n)
  for(let i=0;i<n;i++)act(i,'answer',s.start+2,{index:(s.cards[i][5]+(pattern(i,s.turn)?0:1))%4,turn:s.turn})
  act(0,'poll',s.lock+10)
 }
 const r=show(s,'u0',s.finish)
 assert.equal(r.stage,'result')
 for(const p of s.players)assert(p.raidPct>=70&&p.raidPct<=130)
 return s
}
for(let n=1;n<=8;n++)for(let l=0;l<4;l++){
 const w=run(n,l,()=>true),loss=run(n,l,()=>false)
 assert(w.win&&w.boss===0&&w.players.every(p=>p.raidPct===100))
 assert(!loss.win&&loss.hp===0)
}
for(let l=0;l<4;l++){
 for(let n=1;n<=8;n++){
  const win=run(n,l,()=>true)
  const guarded=win.log.filter(h=>h.phase<=.7)
  assert(guarded.length>0&&guarded.every(h=>h.guard.need===(l>=2?n:Math.ceil(n*2/3))&&h.blocked))
  if(n===1)assert(win.log.every(h=>!h.all&&!h.extra&&!h.loss&&!h.combo))
  const miss=run(n,l,(i,t)=>t%2===0||i!==0)
  for(const h of miss.log.filter(h=>h.phase<=.7&&h.good<n)){
    assert.equal(h.blocked,l<2&&n>=3)
    if(h.afterBoss&&l>=2)assert(h.loss>0)
  }
  if([1,3,8].includes(n))console.log('level',l,'players',n,'perfect',win.log.length,'one miss every other round',miss.win,miss.hp)
 }
}
const split=run(3,1,(i,t)=>i!==2||t%2===0)
console.log('split',split.win,split.players.map(p=>[p.good,p.raidPct]))
assert(split.win&&split.players[0].raidPct===split.players[1].raidPct&&split.players[2].raidPct<100)
const long=run(3,1,(i,t)=>i!==t%3)
console.log('long',long.log.length,long.win)
assert(long.log.length>30&&long.win)
const hard=run(3,2,(i,t)=>i!==t%3)
assert(!hard.win)
assert(hard.log.some(a=>a.phase<=.7&&a.good===2&&a.guard.need===3&&!a.blocked&&a.loss>0))
