(function(){
'use strict';
// The markup is confined to study cards. Quiz prompts stay plain text.
window.hsmExampleCard = function(card, row) {
  const example=card.querySelector('.word-example,.wrong-note-example');
  if (!example || !row || example.dataset.studyExample) return;
  example.dataset.studyExample='1';
  const translation=card.querySelector('.word-translation,.wrong-note-translation');
  const answer=row.exampleAnswer||row.word;
  function highlight(el,term,wholeWord) {
    if(!el||!term) return;
    const text=el.textContent;
    const masked=wholeWord && window.HSMQuiz?.blank(text,term);
    const offset=wholeWord ? (masked ? masked.indexOf('________') : -1) : text.indexOf(term);
    if(offset<0)return;
    const mark=document.createElement('mark');
    mark.textContent=text.slice(offset,offset+term.length);
    el.replaceChildren(text.slice(0,offset),mark,text.slice(offset+term.length));
    return mark.textContent;
  }
  const form=highlight(example,answer,true);
  highlight(translation,row.exampleHighlight,false);
  const tools=document.createElement('div');
  tools.className='hsm-example-tools';
  if(form && form.toLowerCase()!==row.word.toLowerCase()) {
    const hint=document.createElement('span');
    hint.className='hsm-example-form';
    hint.textContent=row.word+' → '+form;
    example.before(hint);
  }
  if(translation) {
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='hsm-example-toggle';
    toggle.dataset.hsmIconReady='1';
    function update() {
      toggle.textContent=translation.hidden?'해석 보기':'해석 숨기기';
      toggle.setAttribute('aria-expanded',String(!translation.hidden));
    }
    toggle.onclick=e=>{e.stopPropagation();translation.hidden=!translation.hidden;update();};
    update();tools.append(toggle);
  }
  example.before(tools);
};
if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
const selector='.hsm-unified-word .word-example,.hsm-unified-word .wrong-note-example,#vocabScreen .word-English,#personalVocabularyScreen .personal-word,#wrongNotebookScreen .wrong-note-word,#hsmSchoolPageBody .hsm-school-word-eng';
const icon='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z" stroke-linejoin="round"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" stroke-linecap="round"/></svg>';
let active=null,utterance=null;
function reset(){if(active){active.classList.remove('is-speaking');active.setAttribute('aria-label',active.dataset.sentence?'예문 전체 듣기':'발음 듣기');active.setAttribute('aria-pressed','false');}active=null;utterance=null;}
function stop(){reset();speechSynthesis.cancel();}
function text(el){const copy=el.cloneNode(true);copy.querySelectorAll('button,.smart-review-number,.hsm-ui-icon').forEach(n=>n.remove());return copy.textContent.trim();}
function play(button,el){const word=text(el);if(!word)return;if(active===button){stop();return;}stop();const u=new SpeechSynthesisUtterance(word);u.lang='en-US';u.rate=.85;const voices=speechSynthesis.getVoices();const voice=voices.find(v=>v.lang==='en-US'&&v.localService)||voices.find(v=>v.lang==='en-US');if(voice)u.voice=voice;active=button;utterance=u;button.classList.add('is-speaking');button.setAttribute('aria-pressed','true');button.setAttribute('aria-label','발음 멈추기');u.onend=()=>{if(utterance===u)reset();};u.onerror=e=>{if(utterance!==u)return;reset();if(!['canceled','interrupted'].includes(e.error))window.HSMDialog?.alert('발음을 재생하지 못했어요. 기기의 영어 음성 설정을 확인한 뒤 다시 눌러주세요.');};speechSynthesis.speak(u);}
function scan(){document.querySelectorAll(selector).forEach(el=>{
  const sentence=el.matches('.word-example,.wrong-note-example');
  let host=el;
  if(sentence){
    host=el.previousElementSibling;
    if(!host?.matches('.hsm-example-tools')){
      host=document.createElement('div');
      host.className='hsm-example-tools';
      el.before(host);
    }
  }
  if(host.querySelector('.hsm-word-audio')||!text(el))return;
  const b=document.createElement('button');b.type='button';b.className='hsm-word-audio';b.dataset.hsmIconReady='1';b.setAttribute('aria-label','발음 듣기');b.setAttribute('aria-pressed','false');if(sentence){b.dataset.sentence='1';b.setAttribute('aria-label','예문 전체 듣기');}b.title=b.getAttribute('aria-label');b.innerHTML=icon;b.addEventListener('keydown',e=>e.stopPropagation());b.addEventListener('pointerdown',e=>e.stopPropagation());b.addEventListener('pointerup',e=>e.stopPropagation());b.onclick=e=>{e.preventDefault();e.stopPropagation();play(b,el);};if(sentence){
    b.append('예문 듣기');
    host.prepend(b);
  }else el.append(b);
  });if(active&&(!active.isConnected||active.closest('[hidden],.hidden')))stop();}
function boot(){scan();let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;scan();});};new MutationObserver(records=>{if(records.some(r=>!r.target.closest?.('.hsm-word-audio')&&(r.type==='attributes'||r.type==='characterData'||[...r.addedNodes,...r.removedNodes].some(n=>!n.matches?.('.hsm-word-audio')))))schedule();}).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','hidden']});document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});window.addEventListener('pagehide',stop);document.addEventListener('click',e=>{if(active&&!e.target.closest('.hsm-word-audio')&&e.target.closest('button,a'))stop();},true);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
