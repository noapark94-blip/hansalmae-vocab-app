import assert from 'node:assert/strict'
import fs from 'node:fs'
import {fresh,transition,member,show} from '../supabase/functions/word-battle/dragon.mjs'
const html=fs.readFileSync(new URL('../public/raid/index.html',import.meta.url),'utf8')
const seat=Function('floor','min',html.slice(html.indexOf('function seat('),html.indexOf('function wall('))+';return seat')(Math.floor,Math.min)
for(let n=2;n<=8;n++){
 const positions=Array.from({length:n},(_,i)=>seat(i,n))
 assert.equal(new Set(positions.map(String)).size,n)
 const s={...fresh(0,0,n,20,10),settings:{game:'dragon'},id:'test',pool:Array.from({length:160},(_,i)=>({word:'word'+i,meaning:'meaning'+i}))}
 for(let i=0;i<n;i++)s.players.push({...member(s,'u'+i,'p'+i),ready:true})
 s.watch.push('viewer')
 function act(user,op,now,p={screenReady:true}){return transition(s,user,'',op,p,now)}
 act('u0','start',100)
 for(let i=0;i<n-1;i++)act('u'+i,'poll',101)
 act('viewer','poll',105)
 act('u0','answer',115,{turn:0,index:1});assert.deepEqual(s.answers,{})
 assert.equal(show(s,'u0',115).q,null);assert.equal(s.log.length,0)
 const slow=structuredClone(s);transition(slow,'u0','','poll',{},141);assert.equal(slow.stage,'closed');assert(!slow.log.length)
 act('u'+(n-1),'poll',116);assert(s.entry)
 for(let i=0;i<n-1;i++)act('u'+i,'poll',117)
 assert.equal(s.start,120.5);assert.equal(s.entry,undefined)
 for(let i=0;i<n;i++){assert.equal(show(s,'u'+i,120).q,null);assert.equal(show(s,'u'+i,121).q.length,5)}
 console.log('PASS',n)
}
