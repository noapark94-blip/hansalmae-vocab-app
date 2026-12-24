import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import fs from 'node:fs';
import {label,wrong} from '../supabase/functions/_shared/quiz.mjs';
import {buildQuestions} from '../supabase/functions/word-battle/questions.mts';
import {gradeEvidence} from '../supabase/functions/api/grading.mts';

const rows = [
 ['impossible','불가능한(↔possible)'],['possible','가능한'],['book','책'],
 ['client','의뢰인[고객]=customer'],['customer','고객'],['odd','이상한, 홀수의[↔even]'],
 ['export','수출하다 (↔ import 수입하다) 명 수출(품) (↔ import 수입(품))'],
 ['safe','형 안전한 (↔ unsafe 안전하지 못한, 위험한) 명 금고'],
 ['job','직업(=occupation)'],['room','방'],['wrap','동 포장하다, 싸다 (↔ unwrap (포장 등을) 풀다) 명 포장지'],
 ['diary','일기'],['fruit','과일'],['page','페이지']
].map(([word,meaning])=>({word,meaning}));
assert.equal(label(rows[6].meaning),'수출하다 명 수출(품)');
assert.equal(label(rows[3].meaning),'의뢰인[고객]');
assert.equal(label(rows[7].meaning),'형 안전한 명 금고');
assert.equal(label('확신하는[확실한] =certain/ 물론, 확실히'),'확신하는[확실한]/ 물론, 확실히');
assert.equal(label('take (something) off'),'take (something) off');
for (const mode of ['engToKor','korToEng','mixed']) {
 const qs=buildQuestions(rows,mode);
 for (const q of qs) {
   assert.equal(new Set(q.options.map(o=>o.text)).size,4);
   assert.equal(q.options.find(o=>o.id===q.correctId).text,q.mode==='engToKor'?label(q.meaning):q.word);
   assert.doesNotMatch([q.prompt,...q.options.map(o=>o.text)].join(' '),/[↔=]/);
 }
}
assert.equal(label('a lot of = lots of'),'a lot of');
assert.equal(label('sought'),'sought');
assert.equal(label('seek의 과거형 (seek: 추구하다, 찾다)'),'추구하다, 찾다 (과거형)');
assert.equal(label('1. 동의어[유의어]의 2. 아주 밀접한'),'1. 동의어[유의어]의 2. 아주 밀접한');
assert.equal(label('devote yourself to N(명사)'),'devote yourself to N');
assert.equal(label('페달/ 페달을 밟다['),'페달/ 페달을 밟다');
assert.equal(label('lie (lay-lain-lying)'),'lie (lay-lain-lying)');
assert.equal(label('A에게 B를 떠올리게 하다'),'A에게 B를 떠올리게 하다');
const same=a=>a;
assert.deepEqual(wrong(rows[0],rows,'korToEng',same),['book','client','odd']);
assert.deepEqual(wrong(rows[2],rows,'korToEng',same),['impossible','client','odd']);
assert.equal(wrong(rows[0],rows.slice(0,4),'engToKor',same).length,3);
const html=fs.readFileSync('public/index.html','utf8');
const dom=new JSDOM(['testScreen','feedback','questionNumber','scoreText','progressBar','questionType','questionText','choices'].map(id=>'<div id="'+id+'"></div>').join(''),{runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window;
w.eval(fs.readFileSync('public/quiz-choices.js','utf8'));
Object.assign(w,{fetch:async()=>({ok:true}),currentLoginToken:"fixture",APPS_SCRIPT_API_URL:"https://example.org/api",answered:false,freeTestStopped:false,questions:[{type:'engToKor',data:rows[0]}],score:0,allWords:rows,currentIndex:0,currentTestContext:{},shuffleArray:same,setTimeout:()=>0,wrongAnswers:[]});
w.eval(html.slice(html.indexOf('const vocabIntegrity='),html.indexOf('    async function stopFreeTest()')));
w.showQuestion();
const button=w.document.querySelector('.choice');
assert.equal(button.textContent,'1. 불가능한');
button.click();
assert.equal(w.score,0,'synthetic click rejected');
assert.equal(w.questions[0].autoClicks,1);
button.onclick({isTrusted:true}); // Simulate the browser gesture in JSDOM.
assert.equal(w.score,1);
assert(button.classList.contains('correct'));
const answer=w.questions[0].submittedAnswer;
assert.equal(answer,rows[0].meaning);
assert.equal(gradeEvidence([{word:rows[0].word,answer,type:'engToKor'}],rows).score,100);
// Re-entering the same question during feedback must not reset grading.
w.showQuestion();
assert.equal(w.document.querySelectorAll('.choice:enabled').length,0);
w.selectAnswer(button,answer);
assert.equal(w.score,1);
assert.equal(w.wrongAnswers.length,0);
assert.equal(w.questions[0].submittedAnswer,answer);
// Start a fresh question to exercise the reverse direction.
w.questions.push({type:'korToEng',data:rows[0]});
w.currentIndex++; w.answered=false; w.showQuestion();
assert.equal(w.document.getElementById('questionText').textContent,'불가능한');
dom.window.close();
console.log('PASS quiz labels, distractors, battle choices and original grading keys');
