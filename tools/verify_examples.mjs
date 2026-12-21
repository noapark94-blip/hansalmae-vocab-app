import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {blank,exampleChoices,wrong} from '../supabase/functions/_shared/quiz.mjs';
import {catalogSpelling,exampleFields} from '../supabase/functions/api/example-bank.mjs';
import {gradeEvidence} from '../supabase/functions/api/grading.mts';
import {JSDOM} from 'jsdom';
const api=readFileSync('supabase/functions/api/index.ts','utf8');
const source=api.slice(api.indexOf('function teacherQuestions('),api.indexOf('function legacyExamView('));
const teacher=Function('shuffle','exampleFields','blank','exampleChoices','wrong',stripTypeScriptTypes(source)+';return teacherQuestions;')(a=>a.slice().reverse(),exampleFields,blank,exampleChoices,wrong);
const fixtures=process.env.EXAMPLE_FIXTURES ? JSON.parse(readFileSync(process.env.EXAMPLE_FIXTURES,'utf8')):null;
// Pronunciations used in the current catalog. Keep the article from giving away the answer.
function takesAn(word) {
  return /^(?:honest|honor|heir|hour|[aei]|o(?!ne\b)|u(?!nique|nanimous|seful|sual|niform|niverse|sage|biquitous|nification))/i.test(word);
}
let count=0;
for(const [book,name,length] of [['고등','high',1259],['수능','csat',1854],['중등','middle',2627]]){
 const list=(await import('../supabase/functions/api/examples-'+name+'.mjs')).default;
 assert.equal(list.length,length);
 const raw=fixtures?.filter(r=>r.b===book);
 const sheetName=book+'단어DB';
 const seen=new Set();
 const words=list.map(([day,word,answer,hint,pos,pool,e,t],index)=>{
  const data=raw?.[index];
  if(data){assert.equal(day,data.d);assert.equal(word,catalogSpelling(data.w,day,book));}
  const row={word:data?.w||word,day,meaning:data?.m||'뜻',example:data?.e||e||'Here: '+answer+'.',translation:data?.t||t||hint,word_sets:{name:sheetName},enabled:true,position:index+1,example_answer:data?.a};
  const fields=exampleFields(row);
  assert.equal(fields.word||row.word,word);
  if(data || e){
    assert(!seen.has(fields.example),fields.example);
    seen.add(fields.example);
    assert.equal(fields.translation.split(hint).length,2,word);
    for(const alternative of pool) {
      assert.equal(alternative[0]===alternative[0].toUpperCase(),answer[0]===answer[0].toUpperCase(),word);
      assert(!blank(fields.example,alternative),word+' contains '+alternative);
    }
  }
  assert.equal(fields.exampleAnswer,answer,word);
  assert(fields.exampleVersion && fields.examplePos===pos,word);
  assert(hint && fields.translation.includes(hint),word);
  assert.equal(pool.length,8,word);
  assert.equal(new Set([answer,...pool].map(o=>o.trim().toLowerCase())).size,9,word);
  const masked=blank(fields.example,answer);
  const article=masked.match(/\b(an?)\s+________/i);
  if(article) for(const option of [answer,...pool]){
    assert.equal(takesAn(option),article[1].toLowerCase()==='an',masked+' '+option);
  }
  assert.equal(masked.replace('________',answer),fields.example,word);
  const options=exampleChoices(fields,[],a=>a.slice().reverse());
  assert.equal(options.length,4);assert(options.includes(answer));
  const evidence={word,day,sheetName,answer,type:'example',exampleVersion:fields.exampleVersion};
  assert.equal(gradeEvidence([evidence],[row]).score,100);
  assert.equal(gradeEvidence([{...evidence,answer:pool[0]}],[row]).score,0);
  count++;
  return row;
 });
 const items=teacher(words,'example',sheetName);
 items.forEach((q,index)=>{
  assert.equal(q.mode,'exampleBlank');
  assert.equal(q.correctAnswer,list[index][2]);
  assert.equal(new Set(q.options).size,4);
  assert.equal(q.prompt.replace('________',q.correctAnswer),q.example);
 });
}
const changed={day:10,word:'satisfy',word_sets:{name:'고등단어DB'}};
const attempt={word:changed.word,day:changed.day,sheetName:'고등단어DB',type:'example'};
for (const [exampleVersion,answer] of [[1,'satisfied'],[2,'satisfy'],[3,'satisfy']]){
  assert.equal(gradeEvidence([{...attempt,exampleVersion,answer}],[changed]).score,100);
  assert.equal(gradeEvidence([{...attempt,exampleVersion,answer:'invented'}],[changed]).score,0);
}
const maintain={day:19,word:'maintain',word_sets:{name:'수능단어DB'}};
for (const [exampleVersion,answer] of [[1,'maintains'],[2,'maintains'],[3,'maintain']]){
 const item={...attempt,day:19,word:'maintain',sheetName:'수능단어DB',exampleVersion,answer};
 assert.equal(gradeEvidence([item],[maintain]).score,100);
 assert.equal(gradeEvidence([{...item,answer:answer==='maintain'?'maintains':'maintain'}],[maintain]).score,0);
}
const evil={day:54,word:'evil',word_sets:{name:'중등단어DB'},meaning:'악한/ 악'};
for (const [day,answer,score] of [[54,'악한/ 악',100],[54,'약한/ 악',100],[54,'약한',0],[58,'약한/ 악',0]]) {
 const item={type:'engToKor',sheetName:'중등단어DB',word:'evil',day,answer};
 assert.equal(gradeEvidence([item],[{...evil,day}]).score,score);
}
const generosity=exampleFields({day:11,word:'generosity',word_sets:{name:'수능단어DB'}});
assert.match(generosity.example,/scholarships/);
assert.match(generosity.translation,/장학금/);
const old={word:'Artic',day:67,word_sets:{name:'중등단어DB'},meaning:'북극의'};
assert.equal(exampleFields(old).word,'Arctic');
assert.equal(exampleFields({...old,source:'manual'}).word,undefined);
assert.equal(catalogSpelling('Artic',66,'중등단어DB'),'Artic');
for(const spelling of ['Artic','Arctic']){
  const response={word:spelling,day:67,sheetName:'중등단어DB',answer:spelling,type:'korToEng'};
  assert.equal(gradeEvidence([response],[old]).score,100);
  assert.equal(gradeEvidence([{...response,answer:'Antarctic'}],[old]).score,0);
}
assert.equal(blank('She rests.','rest'),'');
assert.equal(blank('Go, go!','go'),'');
assert.equal(blank('Is it C++?','C++'),'Is it ________?');
const dom=new JSDOM('<div id="card"><div class="word-example">A chick hatched.</div><div class="word-translation">병아리가 부화했다.</div></div>',{runScripts:'outside-only'});
const w=dom.window;
for(const js of ['quiz-choices','word-audio'])w.eval(readFileSync('public/'+js+'.js','utf8'));
const card=w.document.querySelector('#card');
w.hsmExampleCard(card,{word:'hatch',exampleAnswer:'hatched',exampleHighlight:'부화했다'});
assert.equal(card.querySelector('.word-example mark').textContent,'hatched');
assert.equal(card.querySelector('.word-translation mark').textContent,'부화했다');
assert.equal(card.querySelector('.hsm-example-form').textContent,'hatch → hatched');
const toggle=card.querySelector('button');
toggle.click();assert(card.querySelector('.word-translation').hidden);
toggle.click();assert(!card.querySelector('.word-translation').hidden);
dom.window.close();
console.log('PASS',count,'example sets, distinct choices, teacher blanks, grading and study highlights');
