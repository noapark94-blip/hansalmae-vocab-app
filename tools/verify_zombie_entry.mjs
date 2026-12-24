import vm from 'node:vm'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {transition,show,fresh,member} from '../supabase/functions/word-battle/dragon.mjs'
const script=fs.readFileSync(new URL('../public/zombie/index.html',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0]
function room(n){
 const s={...fresh(0,1,n,3,10),settings:{game:'zombie',mode:'engToKor'},id:'test',pool:Array.from({length:80},(_,i)=>({word:'word'+i,meaning:'meaning'+i}))}
 for(let i=0;i<n;i++)s.players.push({...member(s,'u'+i,'p'+i),ready:true})
 transition(s,'u0','','start',{},100);return s
}
for(const n of [1,2,3,4]){
 const s=room(n)
 if(n===1){assert.equal(s.start,103.5);continue}
 for(let i=0;i<n-1;i++)transition(s,'u'+i,'','poll',{screenReady:true},101)
 transition(s,'u0','','answer',{index:1,turn:0,wave:0},112)
 assert.equal(s.z.time,0);assert.equal(s.players[0].n,0)
 const late=structuredClone(s);transition(late,'u0','','poll',{},141);assert.equal(late.stage,'closed');assert.equal(late.z.hp,100)
 s.watch.push('watch');transition(s,'watch','','poll',{screenReady:true},112);assert(s.entry)
 transition(s,'u'+(n-1),'','poll',{screenReady:true},112);assert(s.entry)
 for(let i=0;i<n-1;i++)transition(s,'u'+i,'','poll',{screenReady:true},113)
 assert(!s.entry);assert.equal(s.start,116.5)
 console.log('PASS gate',n)
}
const s=room(3)
let now=100
const clients=[]
function client(i,fail){
 const uid='u'+i
 let raf,down,timers=[]
 const canvas=()=>({clientWidth:390,width:800,height:1600,getContext:()=>new Proxy({measureText:t=>({width:String(t).length*8}),getImageData:()=>({data:new Uint8ClampedArray(8)}),createImageData:()=>({data:new Uint8ClampedArray(128*128*4)})},{get:(o,k)=>o[k]??(()=>({addColorStop(){}}))}),getBoundingClientRect:()=>({left:0,top:0,width:400,height:800}),addEventListener(k,f){down=f}})
 const box={document:{querySelector:canvas,createElement:canvas},window:{},performance:{now:()=>now*1000},devicePixelRatio:2,matchMedia:()=>({matches:false}),Image:class{set src(x){if(!fail){this.width=this.naturalWidth=2200;this.height=2200;this.complete=true;this.onload?.()}}async decode(){}},Path2D:class{},requestAnimationFrame:f=>raf=f,setTimeout:(f,ms)=>{timers.push([f,now+ms/1000]);return timers.length},clearTimeout(){},parent:{hsmRaidImage:x=>x,hsmRaidStart:structuredClone(show(s,uid,now)),hsmRaidRequest:async(op,p)=>{transition(s,uid,'',op,p,now);return structuredClone(show(s,uid,now))}},console}
 vm.createContext(box);vm.runInContext(script,box)
 return {step(){const list=timers;timers=[];for(let [f,t] of list)if(t<=now)f();else timers.push([f,t]);raf(now*1000)},state:()=>vm.runInContext('[me,loaded,screenReady,visibleTurn,feedback,!!game.entry]',box),tap(){down({isPrimary:true,button:0,clientX:90,clientY:560+s.players[i].card[1][5]*60})}}
}
for(let j=0;j<240;j++){
 now=100+j*.05
 if(j===0||j===15||j===65)clients.push(client(clients.length,j===65))
 for(const cl of clients)cl.step()
 await new Promise(r=>setImmediate(r))
 if(j===100)assert.equal(s.z.time,0)
 if(j===215){console.log('screens',clients.map(x=>x.state()),s.start);for(const c of clients)c.tap()}
}
console.log('answers',s.players.map(v=>v.n));assert(s.players.every(v=>v.n===1))
