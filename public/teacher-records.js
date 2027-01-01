/* Grade-based teacher exam ledger. Times are always shown in Korea time. */
(function(){
'use strict';
const panel=document.getElementById('recordsPanel');if(!panel)return;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const grades=['중1','중2','중3','고1','고2','고3'];
const fmt=(v,full=false)=>{if(!v)return '—';const d=new Date(v);if(!Number.isFinite(+d))return '—';return new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',...(full?{year:'numeric'}:{}),month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(d);};
const monthNow=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit'}).format(new Date());
let mobileObserver;
let grade='고1',month=monthNow,page=0,data=null,filter='all',search='',busy=false,sequence=0,selected=new Set(),lastLoaded=0;
const labels={passed:'통과',failed:'기준 미달',missing:'미응시',progress:'응시 중',retake:'재시험 대기',cancelled:'취소됨',closed:'종료됨'};
panel.innerHTML=`<div class="tr-heading"><div><h2>시험 기록</h2><p>학년별 응시 현황과 회차별 기록</p></div><button type="button" class="outline-btn" id="trRefresh">새로고침</button></div>
<div class="tr-grades" aria-label="학년">${grades.map(g=>`<button type="button" data-grade="${g}" aria-pressed="${g===grade}">${g}</button>`).join('')}</div>
<div class="tr-toolbar"><label>출제월 <input type="month" id="trMonth" value="${month}"></label><label class="tr-all"><input type="checkbox" id="trAllMonths"> 전체 기간</label><label class="tr-search">학생 검색 <input type="search" id="trSearch" placeholder="이름 또는 아이디"></label><button type="button" class="outline-btn" id="trCreate">이 학년 시험 출제</button></div>
<div id="trSummary" class="tr-summary"></div><div class="tr-controls"><div class="tr-filters">${[['all','전체'],['attention','확인 필요'],['missing','미응시'],['failed','재시험'],['passed','통과']].map(([k,v])=>`<button type="button" data-filter="${k}" aria-pressed="${k==='all'}">${v}</button>`).join('')}</div><label class="tr-sort-label">정렬 <select id="trSort"><option value="attention">확인 필요 순</option><option value="name">이름순</option></select></label></div>
<p id="trMessage" role="status" class="tr-message"></p><div id="trLedger"></div>
<div class="tr-bulk" id="trBulk" hidden><span id="trSelected"></span><button type="button" id="trClear" class="outline-btn">선택 해제</button><button type="button" id="trRetake" class="primary-btn">선택 학생 재시험 지정</button></div>
<div class="tr-pages"><button type="button" id="trPrev" class="outline-btn">이전</button><span id="trPage"></span><button type="button" id="trNext" class="outline-btn">다음</button></div><p class="tr-footnote">출제순 20개씩 조회 · 응시일은 제출 시각(한국 시간)입니다. 배정 당시 학년을 우선 적용하고 기록이 없으면 현재 학년을 사용합니다.</p>`;
const $=id=>document.getElementById(id);
const dialog=document.createElement('dialog');dialog.className='tr-dialog';dialog.setAttribute('aria-label','시험 상세 기록');document.body.appendChild(dialog);
function closeDialog(){dialog.close();dialog.innerHTML='';}
dialog.addEventListener('click',e=>{if(e.target.closest('[data-close]'))closeDialog();});
let visibleKeys=new Set();
let sort='attention';
function attention(c){return ['missing','failed','retake','progress'].includes(c.state);}
function matches(c){return filter==='all'||filter==='attention'&&attention(c)||filter==='missing'&&c.state==='missing'||filter==='failed'&&['failed','retake'].includes(c.state)||filter==='passed'&&c.state==='passed';}
function badge(c){return `<span class="tr-status tr-${c.state}">${c.state==='passed'?'✓ ':c.state==='failed'||c.state==='retake'?'↻ ':''}${labels[c.state]}</span>${c.overdue?'<span class="tr-overdue">기한 초과</span>':''}`;}
function score(c){return c.latestScore===null?'—':(c.attempts>1&&c.firstScore!==c.latestScore?`${c.firstScore} → ${c.latestScore}`:`${c.latestScore}`)+'점';}
function summary(){const cs=data.cells;const missing=cs.filter(c=>c.state==='missing').length, failed=cs.filter(c=>['failed','retake'].includes(c.state)).length,pass=cs.filter(c=>c.state==='passed').length;
 $('trSummary').innerHTML=[['all','학생',data.students.length,'명'],['missing','미응시',missing,'건'],['failed','재시험',failed,'건'],['passed','통과',pass,'건']].map(([f,l,n,u])=>`<button type="button" data-filter="${f}"><span>${l}</span><strong>${n}<small>${u}</small></strong></button>`).join('');}
function cell(c,e,mobile=false){if(!c)return '<span class="tr-na">대상 아님</span>';const key=c.examId+':'+c.userId;
return `<div class="tr-cell">${c.retakeEligible&&visibleKeys.has(key)?`<label class="tr-check"><input type="checkbox" data-select="${key}" ${selected.has(key)?'checked':''} aria-label="${esc(e.title)} 재시험 대상 선택"></label>`:''}<button type="button" class="tr-cell-button" data-history="${c.userId}" data-exam="${c.examId}">${mobile?`<span class="tr-exam-name">${esc(e.title)}</span>`:''}${badge(c)}<strong>${score(c)}</strong><time>${c.latestAt?fmt(c.latestAt):'응시 기록 없음'}</time>${c.attempts>1?`<small>${c.attempts}회 응시</small>`:''}${c.passed&&c.state!=='passed'?'<small>이전 통과 기록 있음</small>':''}</button></div>`;}
function render(){if(!data)return;const previousExam=$('trMobileExam')?.value;summary();const map=new Map(data.cells.map(c=>[c.examId+':'+c.userId,c]));
 const rows=data.students.map(s=>({...s,cells:data.cells.filter(c=>c.userId===s.id)})).filter(s=>(!search||(s.display_name+' '+s.student_id).toLowerCase().includes(search.toLowerCase()))&&(filter==='all'||s.cells.some(matches)));
 rows.sort((a,b)=>(sort==='attention'?b.cells.filter(attention).length-a.cells.filter(attention).length:0)||a.display_name.localeCompare(b.display_name,'ko'));
 visibleKeys=new Set(rows.flatMap(s=>s.cells.filter(matches).map(c=>c.examId+':'+c.userId)));
 for(const k of selected)if(!visibleKeys.has(k))selected.delete(k);
 const exams=data.exams;
 $('trLedger').innerHTML=!rows.length?`<div class="tr-empty">${data.students.length?'표시할 시험 기록이 없습니다.':'이 학년에 등록된 학생이 없습니다.'}<p>학년·출제월·필터를 확인해주세요.${data.hasMore?' 다음 페이지에도 시험이 있습니다.':''}</p></div>`:!exams.length?`<div class="tr-empty">이 기간에 배정된 시험이 없습니다.<p>학생 이름을 누르면 이전 시험의 응시 기록을 확인할 수 있습니다.</p></div><div class="tr-archive-students">${rows.map(s=>`<button type="button" class="outline-btn" data-history="${s.id}"><strong>${esc(s.display_name)}</strong><small>${esc(s.student_id)} · 전체 기록 보기</small></button>`).join('')}</div>`:
 `<div class="tr-table-wrap"><table class="tr-table"><thead><tr><th>학생 <small>${rows.length}명</small></th>${exams.map(e=>`<th><span>${esc(e.title)}</span><small>기준 ${e.passing_score}점 · ${e.status==='cancelled'?'취소됨':e.status==='closed'?'종료됨':'출제 '+fmt(e.created_at).split(' ').slice(0,3).join(' ')}</small>${e.ends_at?`<small>마감 ${fmt(e.ends_at)}</small>`:''}<button type="button" class="tr-select-exam" data-select-exam="${e.id}">화면 내 기준 미달 선택</button></th>`).join('')}</tr></thead><tbody>${rows.map(s=>`<tr><th><button type="button" data-history="${s.id}" class="tr-student">${esc(s.display_name)}</button><small>${esc(s.student_id)}</small><span class="tr-needs">${s.cells.filter(attention).length?'확인 '+s.cells.filter(attention).length+'건':s.cells.length?'확인 완료':'배정 없음'}</span></th>${exams.map(e=>`<td>${cell(map.get(e.id+':'+s.id),e)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<div class="tr-mobile-tools"><label>재시험 대상 선택<select id="trMobileExam">${exams.map(e=>`<option value="${e.id}">${esc(e.title)}</option>`).join('')}</select></label><button type="button" class="outline-btn" data-mobile-select="1">화면 내 기준 미달 선택</button></div><div class="tr-mobile">${rows.map(s=>`<article class="tr-student-card"><header><button type="button" data-history="${s.id}" class="tr-student">${esc(s.display_name)}</button><span>${esc(grade)} · ${s.cells.filter(attention).length?'확인 '+s.cells.filter(attention).length+'건':s.cells.length?'확인 완료':'배정 없음'}</span></header><div>${exams.filter(e=>map.has(e.id+':'+s.id)).filter(e=>filter==='all'||matches(map.get(e.id+':'+s.id))).map(e=>cell(map.get(e.id+':'+s.id),e,true)).join('')}</div></article>`).join('')}</div>`;
 mobileObserver?.disconnect();
 const mobile=$('trMobileExam');
 if(mobile){
  if(previousExam&&exams.some(x=>x.id===previousExam))mobile.value=previousExam;
  const title=document.createElement('small');mobile.after(title);
  const updateTitle=()=>{const text=mobile.selectedOptions[0]?.textContent||'';title.textContent=text;const ctx=document.createElement('canvas').getContext('2d');
   if(ctx)ctx.font=getComputedStyle(mobile).font;
   title.hidden=!text||!mobile.clientWidth||(ctx?ctx.measureText(text).width<=mobile.clientWidth-50:text.length<18);};
  mobile.onchange=updateTitle;updateTitle();
  if(window.ResizeObserver){mobileObserver=new ResizeObserver(updateTitle);mobileObserver.observe(mobile)}
 }
 $('trPrev').disabled=page===0;$('trNext').disabled=!data.hasMore;$('trPage').textContent=`${page+1} / ${Math.max(1,data.pageCount)} 페이지`;
 updateBulk();}
function updateBulk(){$('trBulk').hidden=!selected.size;$('trSelected').textContent=selected.size+'건 선택';}
async function load(quiet=false){if(busy)return;busy=true;const seq=++sequence;const key=grade+month+page;$('trRefresh').disabled=true;if(!quiet)$('trMessage').textContent='기록을 불러오는 중입니다…';
 try{const r=await apiCall('teacherGetExamRecords',{grade,month,page});if(seq!==sequence||key!==grade+month+page)return;data=r;lastLoaded=Date.now();selected.clear();render();$('trMessage').textContent='현재 페이지 기준 · '+fmt(new Date().toISOString())+' 갱신';}
 catch(e){$('trMessage').textContent='기록을 불러오지 못했습니다. 새로고침으로 다시 시도해주세요. '+e.message;}
 finally{busy=false;$('trRefresh').disabled=false;if(key!==grade+month+page)load();}}
function change(){selected.clear();data=null;$('trLedger').innerHTML='';$('trSummary').innerHTML='';updateBulk();load();}
async function history(userId,examId='',hp=0,append=false){
 if(!append){dialog.innerHTML='<div class="tr-dialog-head"><h2>시험 상세 기록</h2><button type="button" data-close aria-label="닫기">×</button></div><div id="trHistoryBody">불러오는 중입니다…</div>';dialog.showModal();}
 const body=dialog.querySelector('#trHistoryBody');if(!body)return;
 try{const r=await apiCall('teacherGetRecordHistory',{userId,examId,page:hp});if(!dialog.open||dialog.querySelector('#trHistoryBody')!==body)return;
 const title=dialog.querySelector('h2');title.textContent=r.student.display_name+' · '+(examId?'시험 기록':'전체 응시 기록');
 if(!append)body.innerHTML='<p class="tr-history-note">응시일은 한국 시간 기준 제출 시각입니다. 회차별 점수와 기록을 보관합니다.</p>';
 body.querySelector('[data-more]')?.remove();
 if(!r.results.length&&!append)body.insertAdjacentHTML('beforeend','<p class="tr-empty">아직 제출한 시험이 없습니다.</p>');
 r.results.forEach(x=>{const raw=x.raw_result||{},cut=raw.passingScore??x.teacher_exams?.passing_score,known=cut!==null&&cut!==undefined;const details=Array.isArray(raw.details)?raw.details:null;const wrongs=details?.filter(d=>!d.isCorrect);body.insertAdjacentHTML('beforeend',`<article class="tr-attempt"><div><h3>${esc(raw.examTitle||x.teacher_exams?.title||(raw.sheetName?raw.sheetName+' · 이전 시험':'이전 시험'))}</h3><strong>${x.score}점 <span class="tr-status ${!known?'tr-missing':Number(x.score)>=Number(cut)?'tr-passed':'tr-failed'}">${!known?'점수 기록':Number(x.score)>=Number(cut)?'통과':'기준 미달'}</span></strong></div><p>${x.attempt}차 · ${Number(x.xp||0)} XP · ${Number(x.points||0)}P · <time>${fmt(x.submitted_at,true)}</time></p><p>정답 ${x.correct_count}/${x.question_count} · ${known?'기준 '+cut+'점'+(raw.passingScore==null?' (기존 시험 설정 기준)':''):'기준 점수 미보관'}</p>${details?`<details><summary>오답 ${wrongs.length}개 보기</summary>${wrongs.length?wrongs.map(w=>`<div class="tr-wrong"><strong>${esc(w.english||w.prompt)}</strong><p>${esc(w.meaning)}</p><span>내 답: ${esc(w.submittedAnswer||'미입력')}</span><span>정답: ${esc(w.correctAnswer)}</span></div>`).join(''):'<p>틀린 문제가 없습니다.</p>'}</details>`:'<p class="tr-history-note">이전 기록에는 상세 답안이 저장되어 있지 않습니다.</p>'}</article>`);});
 if(r.hasMore){const btn=document.createElement('button');btn.type='button';btn.className='outline-btn';btn.dataset.more='1';btn.textContent='이전 기록 더 보기';btn.onclick=()=>{btn.disabled=true;history(userId,examId,hp+1,true);};body.append(btn);}
 }catch(e){body.insertAdjacentHTML('beforeend',`<p role="alert">기록을 불러오지 못했습니다. ${esc(e.message)}</p>`);body.querySelector('[data-more]')?.removeAttribute('disabled');}}
window.showStudentExamHistory = (userId,examId='') => history(userId,examId);
function retakeDialog(){const cells=data.cells.filter(c=>visibleKeys.has(c.examId+':'+c.userId)&&selected.has(c.examId+':'+c.userId));const ids=[...new Set(cells.map(c=>c.examId))];if(ids.length!==1){showToast('한 시험의 학생들을 선택해주세요.','error');return;}const exam=data.exams.find(e=>e.id===ids[0]);
 dialog.innerHTML=`<div class="tr-dialog-head"><h2>재시험 지정</h2><button type="button" data-close aria-label="닫기">×</button></div><p>${esc(exam.title)} · ${cells.length}명</p><div class="hub-names">${cells.map(c=>{const s=data.students.find(x=>x.id===c.userId);return '<p>'+esc(s.display_name)+' · '+esc(s.student_id)+' · 최근 '+esc(c.latestScore)+'점</p>'}).join('')}</div><p>기존 점수와 응시 날짜는 그대로 보관합니다.</p><label class="tr-deadline">새 마감일 (선택)<input id="trDeadline" type="datetime-local"></label><p class="tr-history-note">마감된 시험은 새 마감일이 필요합니다. 변경하면 이 시험 전체의 마감일에 적용됩니다. 입력 시각은 한국 시간 기준입니다.</p><p id="trRetakeError" role="alert"></p><button type="button" class="primary-btn" id="trConfirmRetake">${cells.length}명 재시험 지정</button>`;dialog.showModal();
 $('trConfirmRetake').onclick=async()=>{const btn=$('trConfirmRetake');btn.disabled=true;try{const value=$('trDeadline').value;if(value&&exam.ends_at&&Date.parse(value+':00+09:00')<=Date.parse(exam.ends_at))throw Error('기존 마감일 이후로만 연장할 수 있습니다.');if(cells.some(c=>c.overdue)&&!value)throw Error('마감된 시험입니다. 새 마감일을 지정해주세요.');const r=await apiCall('teacherRequestRecordRetakes',{examId:exam.id,userIds:cells.map(c=>c.userId),deadline:value?new Date(value+':00+09:00').toISOString():null});closeDialog();selected.clear();showToast(`${r.count}명에게 재시험을 지정했습니다.`);await load();}catch(e){$('trRetakeError').textContent=e.message;btn.disabled=false;}};
}
panel.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.grade){grade=b.dataset.grade;page=0;panel.querySelectorAll('[data-grade]').forEach(x=>x.setAttribute('aria-pressed',x===b));change();}
 if(b.dataset.filter){selected.clear();filter=b.dataset.filter;panel.querySelectorAll('.tr-filters button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.filter===filter));render();}
 if(b.dataset.history)history(b.dataset.history,b.dataset.exam||'');
 if(b.dataset.selectExam||b.dataset.mobileSelect){const examId=b.dataset.selectExam||$('trMobileExam').value;selected.clear();data.cells.filter(c=>visibleKeys.has(c.examId+':'+c.userId)&&c.examId===examId&&c.state==='failed'&&c.retakeEligible).forEach(c=>selected.add(c.examId+':'+c.userId));render();if($('trMobileExam'))$('trMobileExam').value=examId;if(!selected.size)showToast('현재 검색·필터에 해당하는 기준 미달 학생이 없습니다.');}
});
panel.addEventListener('change',e=>{const key=e.target.dataset.select;if(key){if(!visibleKeys.has(key)){e.target.checked=false;showToast('현재 필터에 포함된 기록만 선택할 수 있어요.');return;}if(e.target.checked){const exam=key.split(':')[0];if([...selected].some(k=>!k.startsWith(exam+':'))){selected.clear();}selected.add(key);}else selected.delete(key);panel.querySelectorAll('[data-select]').forEach(el=>el.checked=selected.has(el.dataset.select));updateBulk();}});
$('trMonth').onchange=()=>{month=$('trMonth').value;page=0;change();};$('trAllMonths').onchange=()=>{$('trMonth').disabled=$('trAllMonths').checked;month=$('trAllMonths').checked?'':$('trMonth').value;page=0;change();};
$('trSearch').oninput=()=>{search=$('trSearch').value.trim();render();};$('trSort').onchange=()=>{sort=$('trSort').value;render();};
$('trRefresh').onclick=()=>load();$('trPrev').onclick=()=>{page--;change();};$('trNext').onclick=()=>{page++;change();};$('trClear').onclick=()=>{selected.clear();render();};$('trRetake').onclick=retakeDialog;
$('trCreate').onclick=()=>{openTab('createPanel');document.getElementById('targetType').value='학년';updateTargetSections();document.getElementById('targetGrade').value=grade;updateSelectedCount();};
const original=window.openTab;window.openTab=function(id){original.apply(this,arguments);if(id==='recordsPanel')load();};
function refresh(){if(!document.hidden&&panel.classList.contains('active')&&!dialog.open&&!selected.size&&Date.now()-lastLoaded>30000)load(true);}
setInterval(refresh,30000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
})();
