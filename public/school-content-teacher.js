(function hansalmaeSchoolContentTeacher() {
  'use strict';
  if (window.__HSM_SCHOOL_CONTENT_TEACHER__) return;
  window.__HSM_SCHOOL_CONTENT_TEACHER__ = true;
  if (!/teacher\.html/i.test(location.pathname)) return;

  var state = { setup: null, bookId: '', sentences: [], selected: new Set(), search: '' };
  function esc(v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;'); }
  function token() { return sessionStorage.getItem('hansalmaeTeacherToken') || ''; }
  function apiUrl() { var base=window.HANSALMAE_CONFIG&&window.HANSALMAE_CONFIG.apiUrl; return String(base||'').replace(/\/api\/?$/,'/school-vocab'); }
  async function call(action,payload) { var r=await fetch(apiUrl(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:action,token:token(),payload:payload||{}})});var j={};try{j=await r.json();}catch(_){}if(!r.ok||!j.success)throw new Error(j&&j.message?j.message:'학교 내신 본문 요청에 실패했습니다.');return j.result; }
  function uid(prefix) { return prefix + Math.random().toString(36).slice(2,9); }

  function addStyle() {
    if (document.getElementById('hsmSchoolContentTeacherStyle')) return;
    var s=document.createElement('style');s.id='hsmSchoolContentTeacherStyle';s.textContent=`
    #hsmSchoolContentTeacherPanel,#hsmSchoolContentTeacherPanel *{box-sizing:border-box}
    .hsm-sc-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(300px,.7fr);gap:18px;align-items:start}
    .hsm-sc-card{background:#fff;border:1px solid #dce6ef;border-radius:20px;padding:20px;box-shadow:0 9px 25px rgba(29, 42, 81,.055);min-width:0}
    .hsm-sc-card h2,.hsm-sc-card h3{margin:0 0 14px;text-align:left;color:#1a274d}.hsm-sc-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .hsm-sc-field{margin:0 0 13px}.hsm-sc-field>label{display:block;margin:0 0 6px;font-size:13px;font-weight:850;color:#3e424e}
    .hsm-sc-field input,.hsm-sc-field textarea{width:100%;border:1px solid #cfdae4;border-radius:12px;padding:11px 12px;background:#fff;color:#202227;font:inherit}
    .hsm-sc-field textarea{min-height:94px;resize:vertical;line-height:1.55}.hsm-sc-help{font-size:12px;line-height:1.55;color:#6d717c;margin-top:6px}
    .hsm-sc-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.hsm-sc-actions button{width:auto!important;margin:0!important;padding:10px 13px!important;border-radius:11px!important;font-size:13px!important}
    .hsm-sc-builder{padding:14px;border:1px solid #dde6ee;border-radius:15px;background:#fafcfe;margin-bottom:14px}
    .hsm-sc-sentence{border:1px solid #dde5ec;border-radius:16px;background:#fff;padding:14px;margin-top:11px}.hsm-sc-sentence-head{display:flex;justify-content:space-between;gap:8px;align-items:center;margin-bottom:10px}.hsm-sc-sentence-num{font-weight:900;color:#25346b}
    .hsm-sc-chunk-line{min-height:72px!important}.hsm-sc-chunks{display:grid;gap:8px;margin-top:10px}.hsm-sc-chunk{padding:11px;border:1px solid #dce4eb;border-radius:13px;background:#fbfdfe}
    .hsm-sc-chunk-top{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}.hsm-sc-chunk-top input{width:100%;border:1px solid #cfdae4;border-radius:10px;padding:9px 10px}
    .hsm-sc-morph{display:grid;grid-template-columns:1fr 1fr 1.2fr 1fr auto auto;gap:7px;align-items:end;margin-top:8px;padding-top:8px;border-top:1px dashed #d5dfe7}.hsm-sc-morph label{display:block;font-size:10px;font-weight:850;color:#626777}.hsm-sc-morph input[type=text]{width:100%;margin-top:4px;padding:8px 9px;border:1px solid #cfdae4;border-radius:9px;font-size:12px}.hsm-sc-case{display:flex!important;align-items:center;gap:4px!important;padding-bottom:7px!important;white-space:nowrap}.hsm-sc-case input{width:auto!important;margin:0!important}
    .hsm-sc-students{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;max-height:330px;overflow:auto;padding:8px;border:1px solid #dce6ef;border-radius:13px}.hsm-sc-student{display:flex;gap:9px;align-items:center;padding:9px;border:1px solid #dce6ef;border-radius:11px;min-width:0}.hsm-sc-student input{width:20px;height:20px;flex:0 0 auto}.hsm-sc-student span{min-width:0}.hsm-sc-student strong,.hsm-sc-student small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hsm-sc-student small{color:#757984;font-size:11px;margin-top:2px}
    .hsm-sc-book{padding:13px;border:1px solid #dce6ef;border-radius:14px;margin-top:9px}.hsm-sc-book-title{font-weight:900;color:#1d2335}.hsm-sc-meta{font-size:12px;line-height:1.55;color:#6d717c;margin:5px 0 10px}.hsm-sc-empty{text-align:center;padding:28px 10px;color:#7c808b}
    .hsm-sc-badge{display:inline-flex;padding:4px 8px;border-radius:999px;background:#f3f8fc;color:#25346b;font-size:11px;font-weight:850}.hsm-sc-sticky{position:sticky;top:14px}
    @media(max-width:900px){.hsm-sc-grid{grid-template-columns:1fr}.hsm-sc-sticky{position:static}.hsm-sc-morph{grid-template-columns:1fr 1fr}.hsm-sc-students{grid-template-columns:1fr}}
    @media(max-width:560px){.hsm-sc-card{padding:15px;border-radius:17px}.hsm-sc-row{grid-template-columns:1fr}.hsm-sc-chunk-top{grid-template-columns:1fr}.hsm-sc-morph{grid-template-columns:1fr}.hsm-sc-field input,.hsm-sc-field textarea{font-size:16px}}
    `;document.head.appendChild(s);
  }

  // Conservative, local phrase boundaries. Explicit slashes always take priority.
  // This is a rule-based suggestion, not a full grammatical parser.
  function smartChunks(text) {
    text = String(text || '').trim();
    if (!text) return [];
    if (text.indexOf('/') >= 0) return text.split('/').map(function(x) { return x.trim(); }).filter(Boolean);
    var words = text.split(/\s+/), lower = words.map(function(w) { return w.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, ''); });
    if (words.length < 4) return [text];
    var auxiliaries = new Set('am is are was were be been being have has had do does did can could will would shall should may might must'.split(' '));
    var verbs = new Set(('begin begins began beginning tell tells act acts explain explains explained work works worked working support supports supported need needs needed emit emits emitted attract attracts attracted coordinate coordinates coordinated benefit benefits benefited fruit fruits learn learns learned learning think thinks thought thinking know knows knew believe believes believed show shows showed make makes made take takes took give gives gave find finds found become becomes became use uses used live lives lived communicate communicates communicated produce produces produced invent invents invented spread spreads multiplied multiply multiplies help helps helped play plays played feel feels felt report reports reported reduce reduces reduced provide provides provided lead leads led endure endures endured investigate investigates investigated focus focuses focused forget forgets forgot remember remembers remembered want wants wanted see sees saw understand understands understood develop develops developed grow grows grew change changes changed').split(' '));
    var preps = new Set('in on at from through with without about into toward towards by for during after before across between among under over beyond of'.split(' '));
    var clause = new Set('when while because although though unless until whether how why where which who whose that'.split(' '));
    var starts = new Set('a an the this these those we they he she it you i some many most all nearby various our their his her its author researcher scientists researchers'.split(' '));
    var cuts = new Set([0]), predicateSeen = false;
    for (var i = 1; i < words.length; i++) {
      var word = lower[i], prev = lower[i - 1], next = lower[i + 1] || '';
      // Keep coordinated noun lists together: microbial, plant, and animal life.
      if (/[,;:]$/.test(words[i - 1]) && (starts.has(word) || clause.has(word) || /^[A-Z]/.test(words[i]) || /[;:]$/.test(words[i - 1]))) {
        cuts.add(i); predicateSeen = false;
      }
      // A preposition + relative pronoun belongs together (in which, of whom).
      if (clause.has(word) && !preps.has(prev) && prev !== 'as' && !(word === 'that' && !predicateSeen)) {
        cuts.add(i); predicateSeen = false;
      }
      if (word === 'as' && (next === 'if' || next === 'though')) { cuts.add(i); predicateSeen = false; }
      // Do not separate auxiliary chains, passive forms, or coordinated verbs.
      if (!predicateSeen && (auxiliaries.has(word) || verbs.has(word)) && !auxiliaries.has(prev) && prev !== 'to' && prev !== 'and' && prev !== 'or' && !preps.has(prev)) {
        cuts.add(i); predicateSeen = true;
      }
      if (preps.has(word)) {
        // Keep common verb complements together.
        var joined = (word === 'of' && /^[A-Z]/.test(words[i - 1]) && /^[A-Z]/.test(words[i + 1] || '')) || (word === 'of' && /^(one|some|most|all|lot|lots|kind|kinds|sort|sorts|instead|because|out)$/.test(prev)) ||
          (word === 'on' && /^(depend|depends|based|rely|relies)$/.test(prev)) ||
          (word === 'for' && /^(look|looks|looking|wait|waits|waiting)$/.test(prev)) ||
          (word === 'in' && /^(interested|believe|believes)$/.test(prev));
        if (!joined) cuts.add(i);
      }
      if (word === 'to' && (verbs.has(next) || auxiliaries.has(next))) cuts.add(i);
    }
    // Avoid isolated function words and tiny fragments; never truncate long clauses.
    var positions = Array.from(cuts).sort(function(a,b) { return a-b; }), out = [], start = 0;
    for (var j = 1; j < positions.length; j++) {
      var end = positions[j];
      if (words.length - end < 2) continue;
      if (end - start < 2 && !verbs.has(lower[start]) && !/^(we|they|he|she|it|you|i)$/.test(lower[start])) continue;
      var last = lower[end - 1];
      if (preps.has(last) || auxiliaries.has(last) || /^(a|an|the|and|or|to|as)$/.test(last)) continue;
      out.push(words.slice(start,end).join(' ')); start = end;
    }
    out.push(words.slice(start).join(' '));
    return out;
  }
  function parseBulkSentences(value) {
    var rows = [], pending = null;
    function clean(text) {
      return String(text || '').trim().replace(/^(?:\d+[.)]|\(\d+\)|[①-⑳])\s*(?=[A-Za-z“"'『「가-힣])/, '');
    }
    String(value || '').split(/\r\n|\n|\r/).forEach(function(raw, index) {
      if (!raw.trim()) return;
      if (raw.indexOf('\t') >= 0) {
        var cols = raw.split('\t'), english = clean(cols.shift());
        if (!english || /[가-힣]/.test(english)) throw new Error((index + 1) + '번째 줄의 영어 문장을 확인해주세요. 영어와 해석은 탭 또는 줄바꿈으로 구분해주세요.');
        pending = {english: english, translation: cols.join('\t').trim()};
        rows.push(pending); return;
      }
      var text = clean(raw);
      if (/[가-힣]/.test(text)) {
        if (!pending) throw new Error((index + 1) + '번째 줄의 해석 앞에 영어 문장이 없습니다. 입력 내용을 확인해주세요.');
        pending.translation += (pending.translation ? ' ' : '') + text;
      } else {
        pending = {english: text, translation: ''}; rows.push(pending);
      }
    });
    return rows.map(function(row) { return newSentence(row.english, row.translation); });
  }

  function newChunk(text){return{id:uid('c'),text:String(text||'').trim(),morphs:[]};}
  function newSentence(english,translation){return{id:uid('s'),translation:translation||'',chunks:smartChunks(english).map(newChunk)};}
  function sentenceText(sentence){return(sentence.chunks||[]).map(function(c){return c.text;}).join(' / ');}

  function studentsHtml(){var students=(state.setup&&state.setup.students)||[];var q=state.search.trim().toLowerCase();return students.filter(function(s){return !q||((s.studentName||'')+' '+(s.studentId||'')+' '+(s.grade||'')).toLowerCase().indexOf(q)>=0;}).map(function(s){return'<label class="hsm-sc-student"><input type="checkbox" data-sc-student="'+esc(s.studentId)+'"'+(state.selected.has(s.studentId)?' checked':'')+'><span><strong>'+esc(s.studentName)+'</strong><small>'+esc([s.grade,s.studentId].filter(Boolean).join(' · '))+'</small></span></label>';}).join('')||'<div class="hsm-sc-empty">검색 결과가 없습니다.</div>';}
  function booksHtml(){var books=(state.setup&&state.setup.books)||[];return books.map(function(b){return'<div class="hsm-sc-book"><div class="hsm-sc-book-title">'+esc(b.title)+'</div><div class="hsm-sc-meta">'+esc([b.schoolName,b.gradeLabel,b.textbook,b.unitLabel].filter(Boolean).join(' · '))+'<br>문장 '+Number(b.sentenceCount||0)+'개 · 학생 '+Number(b.studentCount||0)+'명</div><div class="hsm-sc-actions"><button type="button" class="outline-btn" data-sc-edit="'+esc(b.bookId)+'">수정</button><button type="button" class="danger-btn" data-sc-delete="'+esc(b.bookId)+'">삭제</button></div></div>';}).join('')||'<div class="hsm-sc-empty">아직 만든 학교 내신 본문이 없습니다.</div>';}
  function morphHtml(m,s,c,index){return'<div class="hsm-sc-morph" data-s="'+s+'" data-c="'+c+'" data-m="'+index+'"><label>정답 부분<input type="text" data-mf="answerText" value="'+esc(m.answerText||'')+'" placeholder="Having surveyed"></label><label>학생 제시어<input type="text" data-mf="prompt" value="'+esc(m.prompt||'')+'" placeholder="survey"></label><label>복수 정답 (; 구분)<input type="text" data-mf="answers" value="'+esc((m.answers||[]).filter(function(x){return x&&x!==m.answerText;}).join('; '))+'" placeholder="다른 허용 정답"></label><label>힌트<input type="text" data-mf="hint" value="'+esc(m.hint||'')+'" placeholder="분사구문"></label><label class="hsm-sc-case"><input type="checkbox" data-mf="caseSensitive"'+(m.caseSensitive?' checked':'')+'>대소문자</label><button type="button" class="small-btn" data-sc-remove-morph="1">삭제</button></div>';}
  function sentencesHtml(){return state.sentences.map(function(sentence,si){return'<div class="hsm-sc-sentence" data-sc-sentence="'+si+'"><div class="hsm-sc-sentence-head"><span class="hsm-sc-sentence-num">문장 '+(si+1)+'</span><div class="hsm-sc-actions"><button type="button" class="small-btn" data-sc-up="1">↑</button><button type="button" class="small-btn" data-sc-down="1">↓</button><button type="button" class="danger-btn" data-sc-remove-sentence="1">삭제</button></div></div><div class="hsm-sc-field"><label>해석</label><input data-sc-translation="1" value="'+esc(sentence.translation||'')+'" placeholder="문장 해석"></div><div class="hsm-sc-field"><label>청크 구분 <span class="hsm-sc-help">/ 기호로 나눠 수정한 뒤 적용</span></label><textarea class="hsm-sc-chunk-line" data-sc-chunk-line="1">'+esc(sentenceText(sentence))+'</textarea></div><div class="hsm-sc-actions"><button type="button" class="outline-btn" data-sc-apply-chunks="1">청크 적용</button><span class="hsm-sc-badge">'+sentence.chunks.length+'개 청크</span></div><div class="hsm-sc-chunks">'+sentence.chunks.map(function(chunk,ci){return'<div class="hsm-sc-chunk" data-sc-chunk="'+ci+'"><div class="hsm-sc-chunk-top"><input data-sc-chunk-text="1" value="'+esc(chunk.text)+'" aria-label="청크 내용"><button type="button" class="outline-btn" data-sc-add-morph="1">+ 어형 지정</button></div>'+(chunk.morphs||[]).map(function(m,mi){return morphHtml(m,si,ci,mi);}).join('')+'</div>';}).join('')+'</div></div>';}).join('')||'<div class="hsm-sc-empty">위 입력 칸에 본문을 붙여넣어 문장을 만들어주세요.</div>';}

  function renderPanel(){var p=document.getElementById('hsmSchoolContentTeacherPanel');if(!p)return;p.innerHTML='<div class="hsm-sc-grid"><div class="hsm-sc-card"><h2>학교 내신 본문 · 청크 배열</h2><div class="hsm-sc-row"><div class="hsm-sc-field"><label>본문 이름</label><input id="hsmScTitle" placeholder="예: 배곧고 1학기 중간 3과"></div><div class="hsm-sc-field"><label>학교명</label><input id="hsmScSchool" placeholder="예: 배곧고"></div></div><div class="hsm-sc-row"><div class="hsm-sc-field"><label>학년</label><input id="hsmScGrade" placeholder="예: 고1"></div><div class="hsm-sc-field"><label>교과서</label><input id="hsmScTextbook" placeholder="예: 능률 김성곤"></div></div><div class="hsm-sc-row"><div class="hsm-sc-field"><label>단원</label><input id="hsmScUnit" placeholder="예: Lesson 3"></div><div class="hsm-sc-field"><label>설명</label><input id="hsmScDescription" placeholder="선택 입력"></div></div><div class="hsm-sc-builder"><div class="hsm-sc-field"><label>본문 문장 한꺼번에 추가</label><textarea id="hsmScBulk" placeholder="1. People / learn from their mistakes.\n사람들은 자신의 실수에서 배운다.\n\n2. This story / is about nature.\n이 이야기는 자연에 관한 것이다."></textarea><div class="hsm-sc-help">영어 한 줄, 해석 한 줄로 붙여넣으세요. 문장 번호는 자동으로 제거됩니다. 엑셀의 영어·해석 두 열도 지원합니다. 청크는 문장 구조를 기준으로 자동 제안됩니다. 추가 후 확인·수정할 수 있으며, /로 직접 나눌 수도 있습니다.</div></div><div class="hsm-sc-actions"><button type="button" class="primary-btn" id="hsmScBuild">입력한 문장 추가</button><button type="button" class="outline-btn" id="hsmScAddSentence">빈 문장 추가</button></div></div><div id="hsmScImportStatus" class="hsm-sc-help" role="status" aria-live="polite"></div><div id="hsmScSentences">'+sentencesHtml()+'</div></div><aside class="hsm-sc-sticky"><div class="hsm-sc-card"><h3>배정 학생 <span id="hsmScSelectedCount" class="hsm-sc-badge">'+state.selected.size+'명 선택</span></h3><div class="hsm-sc-field"><input id="hsmScStudentSearch" type="search" placeholder="학생 이름·아이디 검색" value="'+esc(state.search)+'"></div><div class="hsm-sc-actions" style="margin-bottom:8px"><button type="button" class="outline-btn" id="hsmScSelectAll">전체 선택</button><button type="button" class="outline-btn" id="hsmScClearAll">전체 해제</button></div><div id="hsmScStudents" class="hsm-sc-students">'+studentsHtml()+'</div><div class="hsm-sc-actions" style="margin-top:14px"><button type="button" class="primary-btn" id="hsmScSave">본문 저장</button><button type="button" class="outline-btn" id="hsmScNew">새 본문</button></div></div><div class="hsm-sc-card" style="margin-top:14px"><h3>등록한 본문</h3><div id="hsmScBooks">'+booksHtml()+'</div></div></aside></div>';bindPanel(p);}

  function panel(){return document.getElementById('hsmSchoolContentTeacherPanel');}
  function confirmReplace(){
    return !panel().dataset.schoolDraft || HSMDialog.confirm('작성 중인 본문을 지우고 계속할까요? 저장하지 않은 내용은 사라집니다.');
  }
  function bindPanel(p){
    delete p.dataset.schoolDraft;
    p.querySelector('#hsmScSave').textContent=state.bookId?'수정사항 저장':'본문 저장';
    p.oninput=function(e){if(e.target.id!=='hsmScStudentSearch')p.dataset.schoolDraft='1';};
    p.onclick=function(e){
      if(e.target.closest('#hsmScSentences button,#hsmScAddSentence,#hsmScBuild'))p.dataset.schoolDraft='1';
    };
    p.querySelector('#hsmScBuild').onclick=function(){var value=p.querySelector('#hsmScBulk').value;try{var added=parseBulkSentences(value);if(!added.length)return;state.sentences=state.sentences.concat(added);p.querySelector('#hsmScBulk').value='';p.querySelector('#hsmScSentences').innerHTML=sentencesHtml();var missing=added.filter(function(s){return !s.translation;}).length;p.querySelector('#hsmScImportStatus').textContent=added.length+'개 문장 추가'+(missing?' · 해석 없는 문장 '+missing+'개를 확인해주세요.':' · 영어와 해석을 연결했습니다.');}catch(e){p.querySelector('#hsmScImportStatus').textContent=e.message;}};
    p.querySelector('#hsmScAddSentence').onclick=function(){state.sentences.push(newSentence(' / ',''));p.querySelector('#hsmScSentences').innerHTML=sentencesHtml();};
    p.querySelector('#hsmScStudentSearch').oninput=function(){state.search=this.value;
      p.querySelector('#hsmScSelectAll').textContent=state.search.trim()?'검색 결과 선택':'전체 선택';
      p.querySelector('#hsmScStudents').innerHTML=studentsHtml();};
    p.querySelector('#hsmScStudents').onchange=function(e){var input=e.target.closest('[data-sc-student]');if(!input)return;p.dataset.schoolDraft='1';var id=input.getAttribute('data-sc-student');if(input.checked)state.selected.add(id);else state.selected.delete(id);p.querySelector('#hsmScSelectedCount').textContent=state.selected.size+'명 선택';};
    p.querySelector('#hsmScSelectAll').onclick=function(){p.querySelectorAll('#hsmScStudents [data-sc-student]').forEach(function(input){
        if(!input.checked)p.dataset.schoolDraft='1';
        state.selected.add(input.dataset.scStudent);
      });p.querySelector('#hsmScStudents').innerHTML=studentsHtml();p.querySelector('#hsmScSelectedCount').textContent=state.selected.size+'명 선택';};
    p.querySelector('#hsmScClearAll').onclick=function(){if(state.selected.size)p.dataset.schoolDraft="1";state.selected.clear();p.querySelector('#hsmScStudents').innerHTML=studentsHtml();p.querySelector('#hsmScSelectedCount').textContent='0명 선택';};
    p.querySelector('#hsmScSentences').addEventListener('input',syncEditorInput);p.querySelector('#hsmScSentences').addEventListener('change',syncEditorInput);p.querySelector('#hsmScSentences').onclick=handleEditorClick;
    p.querySelector('#hsmScSave').onclick=saveBook;p.querySelector('#hsmScNew').onclick=async function(){if(await confirmReplace())resetForm();};
    p.querySelector('#hsmScBooks').onclick=function(e){var edit=e.target.closest('[data-sc-edit]'),del=e.target.closest('[data-sc-delete]');if(edit)editBook(edit.getAttribute('data-sc-edit'));if(del)deleteBook(del.getAttribute('data-sc-delete'));};
  }
  function locate(e){var sentenceEl=e.target.closest('[data-sc-sentence]');if(!sentenceEl)return null;var si=Number(sentenceEl.getAttribute('data-sc-sentence'));var chunkEl=e.target.closest('[data-sc-chunk]');return{si:si,sentence:state.sentences[si],ci:chunkEl?Number(chunkEl.getAttribute('data-sc-chunk')):-1,chunk:chunkEl?state.sentences[si].chunks[Number(chunkEl.getAttribute('data-sc-chunk'))]:null};}
  function syncEditorInput(e){var at=locate(e);if(!at)return;if(e.target.hasAttribute('data-sc-translation'))at.sentence.translation=e.target.value;if(e.target.hasAttribute('data-sc-chunk-text'))at.chunk.text=e.target.value;var mEl=e.target.closest('[data-m]');if(mEl&&at.chunk){var m=at.chunk.morphs[Number(mEl.getAttribute('data-m'))],field=e.target.getAttribute('data-mf');if(!m||!field)return;if(field==='caseSensitive')m.caseSensitive=e.target.checked;else if(field==='answers')m.answers=String(e.target.value||'').split(';').map(function(x){return x.trim();}).filter(Boolean);else m[field]=e.target.value;}}
  function handleEditorClick(e){var at=locate(e);if(!at)return;if(e.target.closest('[data-sc-remove-sentence]')){state.sentences.splice(at.si,1);document.getElementById('hsmScSentences').innerHTML=sentencesHtml();return;}if(e.target.closest('[data-sc-up]')&&at.si>0){var x=state.sentences.splice(at.si,1)[0];state.sentences.splice(at.si-1,0,x);document.getElementById('hsmScSentences').innerHTML=sentencesHtml();return;}if(e.target.closest('[data-sc-down]')&&at.si<state.sentences.length-1){var y=state.sentences.splice(at.si,1)[0];state.sentences.splice(at.si+1,0,y);document.getElementById('hsmScSentences').innerHTML=sentencesHtml();return;}if(e.target.closest('[data-sc-apply-chunks]')){var line=e.target.closest('[data-sc-sentence]').querySelector('[data-sc-chunk-line]').value;at.sentence.chunks=line.split('/').map(function(x){return x.trim();}).filter(Boolean).map(function(text,i){var old=at.sentence.chunks[i];return old&&old.text===text?old:newChunk(text);});document.getElementById('hsmScSentences').innerHTML=sentencesHtml();return;}if(e.target.closest('[data-sc-add-morph]')&&at.chunk){at.chunk.morphs.push({id:uid('m'),answerText:'',prompt:'',answers:[],hint:'',caseSensitive:false});document.getElementById('hsmScSentences').innerHTML=sentencesHtml();return;}var remove=e.target.closest('[data-sc-remove-morph]');if(remove&&at.chunk){var mEl=remove.closest('[data-m]');at.chunk.morphs.splice(Number(mEl.getAttribute('data-m')),1);document.getElementById('hsmScSentences').innerHTML=sentencesHtml();}}
  function payload(){return{bookId:state.bookId,updatedAt:state.updatedAt||null,title:document.getElementById('hsmScTitle').value,schoolName:document.getElementById('hsmScSchool').value,gradeLabel:document.getElementById('hsmScGrade').value,textbook:document.getElementById('hsmScTextbook').value,unitLabel:document.getElementById('hsmScUnit').value,description:document.getElementById('hsmScDescription').value,sentences:state.sentences,studentIds:Array.from(state.selected)};}
  async function saveBook(){if(panel().inert)return;panel().inert=true;var btn=document.getElementById('hsmScSave');btn.disabled=true;try{var result=await call('teacherSaveContentBook',payload());HSMDialog.alert('학교 내신 본문을 저장했습니다.\n문장 '+result.sentenceCount+'개 · 학생 '+result.studentCount+'명');await loadSetup();}catch(e){HSMDialog.alert(e.message);}finally{btn.disabled=false;panel().inert=false;}}
  async function editBook(id){
    if(panel().inert||!(await confirmReplace()))return;
    panel().inert=true;
    try{var d=await call('teacherGetContentBook',{bookId:id});state.search="";state.bookId=id;state.updatedAt=d.updatedAt;state.sentences=d.sentences||[];state.selected=new Set((d.students||[]).map(function(s){return s.studentId;}));renderPanel();[['hsmScTitle',d.title],['hsmScSchool',d.schoolName],['hsmScGrade',d.gradeLabel],['hsmScTextbook',d.textbook],['hsmScUnit',d.unitLabel],['hsmScDescription',d.description]].forEach(function(x){var el=document.getElementById(x[0]);if(el)el.value=x[1]||'';});window.scrollTo({top:0,behavior:'smooth'});}catch(e){HSMDialog.alert(e.message);}finally{panel().inert=false;}}
  async function deleteBook(id){if(!(await HSMDialog.confirm('이 학교 내신 본문을 삭제할까요?\n학생에게서도 함께 사라집니다.')))return;try{await call('teacherDeleteContentBook',{bookId:id});
      state.setup.books=state.setup.books.filter(b=>b.bookId!==id);
      if(state.bookId===id)resetForm();
      else document.getElementById('hsmScBooks').innerHTML=booksHtml();}catch(e){HSMDialog.alert(e.message);}}
  function resetForm(){state.bookId='';state.updatedAt=null;state.sentences=[];state.selected.clear();state.search='';renderPanel();}
  async function loadSetup(){if(state.loading)return;state.loading=true;var p=document.getElementById('hsmSchoolContentTeacherPanel');p.innerHTML='<div class="hsm-sc-card">학교 내신 본문을 불러오는 중입니다.</div>';try{state.setup=await call('teacherContentSetup');state.bookId='';state.updatedAt=null;state.sentences=[];state.selected.clear();state.search='';renderPanel();}catch(e){p.innerHTML='<div class="hsm-sc-card"><div class="hsm-sc-empty">'+esc(e.message)+'</div></div>';}finally{state.loading=false;}}
  function install(){if(!token())return;addStyle();var tabs=document.querySelector('.tabs'),app=document.querySelector('.app');if(!tabs||!app||document.getElementById('hsmSchoolContentTeacherPanel'))return;var button=document.createElement('button');button.type='button';button.className='tab-btn';button.textContent='학교 내신 본문';button.dataset.hsmIcon='file';button.dataset.tab='hsmSchoolContentTeacherPanel';tabs.appendChild(button);var panel=document.createElement('section');panel.id='hsmSchoolContentTeacherPanel';panel.className='panel';app.appendChild(panel);button.onclick=function(){document.querySelectorAll('.tab-btn').forEach(function(b){b.classList.remove('active');});document.querySelectorAll('.panel').forEach(function(x){x.classList.remove('active');});button.classList.add('active');panel.classList.add('active');if(!panel.inert&&!panel.dataset.schoolDraft&&!state.bookId)loadSetup();};}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){setTimeout(install,250);},{once:true});else setTimeout(install,250);
})();


