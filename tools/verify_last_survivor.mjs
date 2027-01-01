import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../supabase/functions/api/index.ts',import.meta.url),'utf8');
// Strip TypeScript using the same runtime as the existing API regression tests.
const {stripTypeScriptTypes}=await import('node:module');
const body=source.split('case "getStudentEmblems": {')[1].split('case "equipStudentEmblem":')[0].trim().slice(0,-1);
const fn=new (Object.getPrototypeOf(async function(){}).constructor)('admin','profileFromToken','experienceView','args','attendanceStreak','perfectTestStreak','eligibleFinalRankingWin','consecutiveMonthlyWins','num','str','grantXp','emblemImage',stripTypeScriptTypes('async function fixture(){'+body+'}').replace(/^async function fixture\(\)\s*\{/, '').replace(/\}\s*$/, ''));
let count=0,owned=[],grants=0;
const setting={id:'achievement_last_survivor',name:'최후의 생존자',image_path:'./images/emblems/achievement-last-survivor.png',condition_type:'ZOMBIE_ENDLESS_BEST',condition_value:20};
const admin={rpc:async name=>({data:name==='zombie_survivor_best'?count:null}),from(table){
 let insert=null;
 const q={select(){return q;},eq(){return q;},gte(){return q;},order(){return q;},limit(){return q;},upsert(rows){insert=rows;return q;},then(resolve,reject){try{if(insert)for(const row of insert)if(!owned.some(x=>x.emblem_id===row.emblem_id))owned.push({...row,equipped:false,form:'A'});return Promise.resolve({data:table==='emblem_settings'?[setting]:table==='student_emblems'?owned.map(x=>({...x})):[],count:0}).then(resolve,reject);}catch(e){return Promise.reject(e).then(resolve,reject);}}};return q;
}};
const run=()=>fn(admin,async()=>({id:'fixture'}),async()=>({level:1}),['token'],()=>0,()=>0,()=>false,()=>0,Number,String,async()=>{grants++;},e=>e.image_path);
for(count=0;count<20;count++){const r=await run();assert.equal(r.emblems[0].owned,false);assert.equal(r.emblems[0].progressValue,count);assert.equal(r.emblems[0].progressLabel,`최고 기록 ${count} / 20웨이브`);}
count=20;let r=await run();assert.equal(r.emblems[0].owned,true);assert.equal(r.newlyGrantedEmblems[0].emblemName,'최후의 생존자');assert.equal(grants,1);assert.equal(r.emblems[0].conditionText,'좀비 디펜스 무한 모드 20웨이브 이상');
count=27;r=await run();assert.equal(r.emblems[0].progressValue,27);assert.equal(r.emblems[0].progressPercent,100);assert.equal(grants,1);assert.equal(r.newlyGrantedEmblems.length,0);
console.log('PASS survivor: locked 0-19, unlock 20, 27 no regrant');
