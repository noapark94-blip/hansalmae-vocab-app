window.Hub=(()=>{
 'use strict';
 const esc=escapeHtml, id=x=>document.getElementById(x),val=x=>id(x).value;
 const btn=(action,title,key='',cls='')=>`<button type="button" class="hub-btn ${cls}" data-hub="${action}" data-key="${esc(key)}">${esc(title)}</button>`;
 const fail=e=>showToast(e.message||'다시 시도해주세요.','error');
 const at=()=>toKoreaDateKey(new Date());
 let exams=[],prefs=[],week={},pending=null,reviewCount=null,latest=null,estimateSeq=0;
 const byId=k=>exams.find(e=>e.시험ID===k);
 const phase=e=>e.상태==='취소'?'취소':e.state==='closed'||Date.parse(e.마감일시)<Date.now()?'마감':Date.parse(e.시작일시)>Date.now()?'예정':'진행 중';
 const failed=(s,e)=>s.status==='completed'&&s.score!=null&&Number(s.score)<Number(s.cut??e.기준점수);
 const missing=s=>s.status==='assigned'&&!s.waiting;
 const due=e=>e.마감일시&&toKoreaDateKey(new Date(e.마감일시))===at();
 async function load(refresh=false){
  if(pending)return pending;
  pending=apiCall('teacherWorkspace',refresh).then(r=>{exams=r.exams;if(r.prefs){prefs=r.prefs;week=r.week;renderPrefs();}return exams}).finally(()=>pending=null);
  return pending;
 }
 function modal(title,body,action,save){
  const d=document.createElement('dialog');d.className='hub-modal';d.setAttribute('aria-label',title);
  d.innerHTML=`<div class="hub-head"><h2>${esc(title)}</h2><button type="button" class="hub-btn" aria-label="닫기">닫기</button></div>${body}<p role="alert"></p>${save?'<button type="button" class="primary-btn">'+esc(action)+'</button>':''}`;
  document.body.append(d);d.querySelector('button').onclick=()=>d.close();d.onclose=()=>d.remove();d.showModal();
  if(save){const b=d.querySelector('.primary-btn');b.onclick=async()=>{b.disabled=true;try{await save(d);d.close()}catch(e){d.querySelector('[role=alert]').textContent=e.message}finally{b.disabled=false}}}
  return d;
 }
 function review(n){reviewCount=Number(n);if(id('riskCount'))id('riskCount').textContent=n+'건'}
 const metric=(a,n,label)=>`<button class="hub-metric" data-hub="${a}"><span>${label}</span><strong ${a==='risk'?'id="riskCount"':''}>${n}</strong><span aria-hidden="true">↗</span></button>`;
 function card(e,full=false){
  const k=e.시험ID,rows=e.people||[],done=rows.filter(s=>s.status==='completed').length,total=rows.length,
   miss=rows.filter(missing).length,low=rows.filter(s=>failed(s,e)).length,stage=phase(e),active=e.state==='active',cut=e.기준점수??80;
  return `<article class="hub-exam"><div class="hub-head"><h3>${esc(e.시험제목)}</h3><span class="hub-pill">${stage}</span></div>
  <p>${esc(e.DB명||e.출제방식)} · ${Number(e.문제수)}문제 · 기준 ${Number(cut)}점</p>
  <p>${esc(formatDate(e.시작일시))} ~ ${esc(formatDate(e.마감일시))}</p>
  <div class="hub-head"><b>완료 ${done} / ${total}명</b><span>미응시 ${miss} · 기준 미달 ${low}</span></div>
  <progress value="${done}" max="${total||1}"></progress>
  <div class="hub-tools">${btn('status','응시 현황',k,'hub-blue')}${btn('copy','복사',k)}${full?btn('detail','시험 내용',k):''}
  ${full&&active&&e.마감일시?btn('extend','마감 연장',k):''}${full&&stage==='진행 중'?btn('remind','미완료 알림',k):''}</div>
  ${full?`<details><summary>재시험 및 관리</summary><div class="hub-tools">${active?btn('low','기준 미달 재시험',k)+btn('all','완료자 전체 재시험',k)+btn('select','학생 선택 재시험',k)+btn('cancel','출제 취소',k):''}${btn('delete','목록에서 삭제',k,'hub-red')}</div></details>`:''}</article>`;
 }
 async function home(){
  id('hubDate').textContent=at().replaceAll('-','.')+'  ·  한국 시간';
  try{await load();const active=exams.filter(e=>phase(e)==='진행 중');
   const people=fn=>new Set(active.flatMap(e=>e.people.filter(s=>fn(s,e)).map(s=>s.id))).size;
   id('homeBody').innerHTML=`<div class="hub-stats">${metric('due',exams.filter(e=>due(e)&&e.state==='active').length+'건','오늘 마감')}${metric('missing',people(missing)+'명','진행 중 미응시')}${metric('failed',people(failed)+'명','기준 미달')}${metric('risk',reviewCount===null?'조회':reviewCount+'건','공정성 검토')}</div>
   <button type="button" class="hub-week" data-hub="week"><div><b>최근 7일 학습</b><small>오늘 포함 · 학생별 학습 보기 →</small></div><div><b>${week.students}명</b> 참여</div><div><b>${week.count}회</b> 제출</div><div><b>${week.questions.toLocaleString()}문제</b> 풀이</div><div><b>${week.questions?Math.round(week.correct*100/week.questions)+'%':'—'}</b> 정답률</div></button>
   <div class="hub-head"><h2>최근 시험</h2>${btn('list','전체 보기 →')}</div><div class="hub-grid">${exams.slice(0,4).map(e=>card(e)).join('')||'<div class="hub-box"><b>첫 시험을 만들어 보세요</b><p>단어 범위와 대상 학생을 선택하면 배정 전에 내용을 확인할 수 있어요.</p>'+btn('create','시험 만들기','','hub-blue')+'</div>'}</div>`;
  }catch(e){id('homeBody').textContent=e.message+' · 새로고침으로 다시 시도해주세요.'}
 }
 function list(data){
  if(data)exams=data;
  const matches=exams.filter(e=>e.시험제목.toLowerCase().includes(val('listQuery').trim().toLowerCase())&&(!id('listState').selectedIndex||phase(e)===val('listState'))&&(!id('listGrade').selectedIndex||e.people.some(p=>p.grade===val('listGrade'))));
  id('examList').innerHTML=matches.map(e=>card(e,true)).join('')||'<p class="empty">'+(exams.length?'조건에 맞는 시험이 없습니다.':'아직 생성된 시험이 없습니다.')+'</p>';
  id('deleteAllExamsBtn').disabled=!exams.length;
 }
 function selectHome(a){
  const items=exams.filter(e=>a==='due'?due(e)&&e.state==='active':phase(e)==='진행 중');
  const html=items.map(e=>{
    const rows=e.people.filter(s=>a==='due'||(a==='missing'?missing(s):failed(s,e)));
    if(!rows.length&&a!=='due')return '';
    return `<section><h3>${esc(e.시험제목)} · ${rows.length}명</h3><p>${rows.map(s=>esc(s.grade+' '+s.name)+(a==='failed'?' '+s.score+'점':'')).join(' · ')}</p>${btn('status','현황 보기',e.시험ID)}</section>`;
  }).join('');
  modal({due:'오늘 마감',missing:'진행 중 미응시',failed:'기준 미달'}[a],html||'해당하는 항목이 없습니다.');
 }
 async function after(k){
  clearTeacherReadCache();await load();
  if(id('listPanel').classList.contains('active'))list();
  if(id('homePanel').classList.contains('active'))await home();
  if(currentStatusExamId===k)await showExamStatus(k);
 }
 function deadline(e){return `<label>새 마감일 · 한국 시간<input type="datetime-local" id="newEnd" min="${toLocalInputValue(new Date(Math.max(Date.now(),Date.parse(e.마감일시)||0)+60000))}"></label><p>마감일 변경은 이 시험의 모든 학생에게 적용됩니다. 기존 제출 기록은 유지됩니다.</p>`}
 function endValue(d,e){
  const input=d.querySelector('#newEnd');if(!input)return null;
  if(!input.value||!input.checkValidity()||parseKoreaInput(input.value).getTime()<=Math.max(Date.now(),Date.parse(e.마감일시)||0))throw Error('기존 마감일과 현재 시각보다 뒤로 설정하세요.');
  return parseKoreaInput(input.value).toISOString();
 }
 async function retake(e,mode,one){
  const r=await apiCall('teacherGetExamStatus',e.시험ID);
  const targets=r.students.filter(s=>s.응시상태==='완료'&&s.uid&&s.enabled!==false&&(!one||s.uid===one)&&(mode!=='low'||s.최고점!=null&&s.최고점!==''&&Number(s.최고점)<Number(s.cut??e.기준점수)));
  if(!targets.length)return HSMDialog.alert('조건에 맞는 응시 완료자가 없습니다.');
  const rows=targets.map((s,i)=>`<label class="hub-check"><input type="checkbox" value="${i}" ${mode==='select'?'':'checked'}>${esc(s.학생이름)} · ${esc(s.학생ID)} · 최고 ${esc(s.최고점)}점</label>`).join('');
  const d=modal('재시험 대상 확인',`<b>${esc(e.시험제목)} · 기준 ${e.기준점수}점</b><p>선택한 완료자에게만 재시험 알림을 보냅니다. 기존 최고점은 유지됩니다.</p><div class="hub-names">${rows}</div>${r.examDeadlineEnded?deadline(e):''}`,'재시험 지정',async dialog=>{
    const ids=[...dialog.querySelectorAll('input:checked')].map(x=>targets[+x.value].uid);
    if(!ids.length)throw Error('학생을 선택하세요.');
    const result=await apiCall('teacherRequestRecordRetakes',{examId:e.시험ID,userIds:ids,deadline:endValue(dialog,e)});
    showToast(result.count+'명에게 재시험을 지정했습니다.','success');after(e.시험ID).catch(fail)
  });
  d.onchange=()=>{d.querySelector('.primary-btn').textContent=d.querySelectorAll('input:checked').length+'명 재시험 지정'};d.onchange();
 }
 function status(r){
  latest=r;
  const e=byId(r.examId);if(!e)return;
  const f=val('statusFilter'),q=val('statusQuery').trim().toLowerCase();
  id('statusModal').querySelector('h2').textContent=e.시험제목+' · 응시 현황';
  id('statusSummary').innerHTML=[['전체',r.totalCount],['완료',r.completedCount],['시험중',r.inProgressCount||0],['미응시',r.students.filter(s=>s.응시상태==='미응시'&&!s.재응시가능).length]].map(([n,c])=>`<button class="hub-btn" data-hub="filter" data-key="${n}">${n} ${c}</button>`).join('');
  id('statusTableBody').innerHTML=r.students.map(s=>{
   const low=s.응시상태==='완료'&&s.최고점!=null&&s.최고점!==''&&Number(s.최고점)<Number(s.cut??e.기준점수);
   const state=s.재응시가능?'재시험 대기':s.응시상태;
   if(f!=='전체'&&!(f==='기준 미달'?low:state===f)||!(s.학생이름+' '+s.학생ID).toLowerCase().includes(q))return '';
   const actions=(s.uid?btn('history','기록·오답',s.uid):'')+(e.state!=='active'||s.enabled===false?'':s.응시상태==='완료'?btn('one','재시험',s.uid):s.마감종료?btn('extend','마감 연장',e.시험ID):'');
   const cells=[s.학생이름,s.학생ID,s.학년,(s.마감종료?'마감 · ':'')+(low?'기준 미달':state),(s.응시회차||0)+'회',s.최근점수==null||s.최근점수===''?'—':s.최근점수+'점',s.최고점==null||s.최고점===''?'—':s.최고점+'점',s.문제수?s.정답수+'/'+s.문제수:'—',formatDateTime(s.완료일시)];
   return '<tr>'+cells.map((x,i)=>'<td data-label="'+['학생','아이디','학년','상태','응시','최근','최고','정답','완료'][i]+'">'+(i===0&&s.장착엠블럼?.imagePath?'<img class="hsm-teacher-emblem" src="'+esc(s.장착엠블럼.imagePath)+'" alt="">':'')+esc(x)+'</td>').join('')+'<td>'+actions+'</td></tr>';
  }).join('')||'<tr><td colspan="10">조건에 맞는 학생이 없어요.</td></tr>';
 }
 const wordCounts=new Map();
 async function available(p){
  let count=0;
  if(p.dbName){
   if(!wordCounts.has(p.dbName))wordCounts.set(p.dbName,apiCall('teacherWordCounts',p.dbName).catch(e=>{wordCounts.delete(p.dbName);throw e}));
   const days=await wordCounts.get(p.dbName);
   for(const [day,n] of Object.entries(days))if(+day>=p.startDay&&+day<=p.endDay)count+=n;
  }
  if(p.directWordsText)for(const line of p.directWordsText.split(/\r?\n/)){
   const [word,meaning]=line.split(line.includes('\t')?'\t':line.includes('|')?'|':',');
   if(word?.trim()&&meaning?.trim())count++;
  }
  return count;
 }
 function summary(){id('createSummary').textContent=id('selectedCount').textContent+' · '+(val('questionCount')||0)+'문제 설정 · 기준 '+val('passingScore')+'점'}
 const reward=(n,p)=>'만점 예상 '+Math.round(n*2.4)+' XP · '+(p.givePoint?Math.floor(n*1.5):0)+'P';
 async function estimate(){
  const seq=++estimateSeq,p=getPayload();summary();
  try{const count=await available(p);if(seq!==estimateSeq)return;
   const n=Math.min(count,p.questionCount);
   id('rewardEstimate').textContent='등록 단어 '+count+'개 · '+(count<4?'최소 4개가 필요합니다.':'출제 예정 '+n+'문제 · '+reward(n,p));
  }catch(e){if(seq===estimateSeq)id('rewardEstimate').textContent='단어 수 조회 실패 · 범위를 다시 선택해주세요.'}
 }
 async function confirmExam(p){
  const count=await available(p);
  if(count<4)throw Error('단어를 4개 이상 등록해주세요.');
  const selected=setupData.students.filter(s=>p.targetType==='전체'||(p.targetType==='학년'?s.grade===p.targetGrade:p.targetStudentIds.includes(s.studentId)));
  if(!selected.length)throw Error('대상 학생을 확인하세요.');
  const n=Math.min(p.questionCount,count);
  p.confirmedCount=n;p.confirmedIds=selected.map(s=>s.studentId);
  return HSMDialog.confirm({title:'시험 배정 확인',action:'시험 생성 및 알림',message:[
   p.title,[p.sourceType,p.dbName,p.dbName?'Day '+p.startDay+'~'+p.endDay:''].join(' '),
   id('questionMode').selectedOptions[0].textContent+' · '+n+'문제'+(n<p.questionCount?' (단어 수에 맞춰 조정)':'')+' · 기준 '+p.passingScore+'점',
   (p.startAt||'즉시').replace('T',' ')+' ~ '+(p.deadlineAt||'마감 없음').replace('T',' '),
   '재시험 '+(p.allowRetake?'허용':'제한')+' · '+reward(n,p),
   '배정 '+selected.length+'명 · '+selected.map(s=>s.studentName+'('+s.studentId+')').join(', ')].join('\n')});
 }
 function renderPrefs(){
  for(const [kind,field,placeholder] of [['group','groups','저장한 반'],['template','templates','저장한 설정']]){
   const old=val(field);
   id(field).innerHTML='<option value="">'+placeholder+'</option>'+prefs.filter(x=>x.key.startsWith('voca315:'+kind+':')).map(x=>'<option value="'+esc(x.key)+'">'+esc(x.key.slice(kind.length+9))+'</option>').join('');
   if(prefs.some(x=>x.key===old))id(field).value=old;
  }
 }
 async function preset(kind,remove=false){
  const group=kind==='group',field=group?'groups':'templates',key=val(field);
  if(group&&!remove&&!selectedStudentIds.size)throw Error('반에 넣을 학생을 선택하세요.');
  const label=remove?key.slice(kind.length+9):(await HSMDialog.prompt(group?'반 이름을 입력하세요. 현재 선택한 학생을 저장합니다.':'설정 이름을 입력하세요. 범위·문항·배점 조건만 저장합니다.',''))?.trim();
  if(!label)return;
  const exists=prefs.some(x=>x.key==='voca315:'+kind+':'+label);
  if((exists||remove)&&!await HSMDialog.confirm(label+(remove?' 설정을 삭제할까요?':' 설정을 덮어쓸까요?')))return;
  const {sourceType,dbName,startDay,endDay,questionCount,questionMode,passingScore,allowRetake,givePoint}=getPayload();
  const result=await apiCall('teacherSavePreset',{kind,label,remove,ids:[...selectedStudentIds],settings:{sourceType,dbName,startDay,endDay,questionCount,questionMode,passingScore,allowRetake,givePoint}});
  prefs=prefs.filter(x=>x.key!==result.key);if(!remove)prefs.push(result);renderPrefs();if(!remove)id(field).value=result.key;
  showToast(remove?'삭제했습니다.':'저장했습니다.','success')
 }
 function applySettings(p){
  const radio=$$('input[name=sourceType]').find(x=>x.value===p.sourceType);if(!radio)throw Error('이 시험은 교재 관리에서 열어주세요.');
  radio.checked=true;
  for(const k of ['dbName','startDay','endDay','questionCount','questionMode','passingScore'])if(p[k]!==''&&p[k]!=null)id(k).value=p[k];
  for(const k of ['allowRetake','givePoint'])id(k).checked=!!p[k];
  updateSourceSections();estimate();
 }
 async function copy(k){
  if(!k)throw Error('복사할 시험이 없습니다.');
  if((val('title')||val('directWordsText')||selectedStudentIds.size)&&!await HSMDialog.confirm('작성 중인 내용과 선택한 학생을 초기화하고 복사할까요?'))return;
  const {exam:e,words}=await apiCall('teacherGetExamDetails',k);
  applySettings({sourceType:e.출제방식,dbName:e.DB명,startDay:e.시작Day,endDay:e.마지막Day,questionCount:e.문제수,questionMode:e.문제유형,passingScore:e.기준점수,allowRetake:e.재시험허용,givePoint:e.포인트지급});
  id('title').value=e.시험제목+' (복사)';
  id('directWordsText').value=words.filter(w=>e.출제방식==='직접입력'||w.출처==='manual').map(w=>[w.영어,w.뜻,w.예문,w.해석].join('\t')).join('\n');
  id('targetType').value='학생선택';id('studentSearch').value='';id('onlySelected').checked=false;
  clearAllStudents();renderStudents();updateTargetSections();setDefaultDates();openTab('createPanel');window.hsmTeacherDirty_=true;
  showToast('현재 단어장 기준으로 복사했습니다. 대상 학생을 선택해주세요.');
 }
 async function overview(student,el){
  const r=await apiCall('teacherStudyOverview',student.id);
  if(!el.isConnected)return;
  const row=(n,o)=>'<tr><th>'+n+'</th>'+o.types.map(x=>'<td>'+x+'</td>').join('')+'<td>'+o.correct+'/'+o.questions+'</td></tr>';
  el.innerHTML=`<div class="hub-note"><b>Lv.${r.xp?.level||1} · ${esc(r.xp?.title||'단어병아리')}</b><br>누적 ${r.xp?.total_xp||0} XP · 이번 달 ${r.points}P<br>최근 접속 ${esc(formatDateTime(r.seen))}</div>
  <h3>학습량 · 응시 횟수</h3><table><thead><tr><th>기간</th><th>일반</th><th>교사</th><th>수행</th><th>게임</th><th>정답/문항</th></tr></thead><tbody>${row('7일',r.week)}${row('30일',r.month)}</tbody></table>
  <h3>미완료 시험</h3>${r.missed.map(x=>'<p>'+esc(x.teacher_exams.title)+' · '+(Date.parse(x.teacher_exams.ends_at)<Date.now()?'마감':Date.parse(x.teacher_exams.starts_at)>Date.now()?'예정':x.status==='in_progress'?'시험 중':'미응시')+'</p>').join('')||'없음'}
  <h3>자주 틀린 단어 · 미학습 오답</h3>${r.wrong.map(x=>'<p><b>'+esc(x.word)+'</b> · '+esc(x.meaning)+' ('+x.wrong_count+'회)</p>').join('')||'없음'}`;
 }
 async function action(b){
  const a=b.dataset.hub,k=b.dataset.key,e=byId(k);
  if(a==='list'){id('listState').selectedIndex=0;id('listGrade').selectedIndex=0;id('listQuery').value='';return openTab('listPanel')}
  if(a==='create')return openTab('createPanel');
  if(a==='week')return modal('최근 7일 학습', (week.people||[]).slice().sort((a,b)=>a.name.localeCompare(b.name,'ko')).map(x=>'<section><b>'+esc(x.grade)+' '+esc(x.name)+'</b><p>'+x.count+'회 제출 · '+x.questions+'문제 중 '+x.correct+'개 정답</p></section>').join('')||'최근 7일간 제출한 기록이 없습니다.');
  if(a==='risk')return id('integrityOpen').click();
  if(['due','missing','failed'].includes(a))return selectHome(a);
  if(a==='status'){b.closest('dialog')?.close();return showExamStatus(k)}
  if(a==='filter'){id('statusFilter').value=k;return status(latest)}
  if(a==='history')return window.showStudentExamHistory(k,currentStatusExamId);
  if(a==='one')return retake(byId(currentStatusExamId),'single',k);
  if(a==='detail')return showExamDetails(k);
  if(a==='copy')return copy(k);
  if(a==='extend')return modal('마감 연장','<h3>'+esc(e.시험제목)+'</h3><p>기존 마감 '+esc(formatDateTime(e.마감일시))+'</p>'+deadline(e),'전체 마감 연장',async d=>{
   await apiCall('teacherExtendDeadline',{examId:k,previous:e.마감일시,deadline:endValue(d,e)});
   showToast('마감일을 연장했습니다.','success');after(k).catch(fail);
  });
  if(a==='remind'){
   const users=e.people.filter(s=>s.status!=='completed');
   if(!users.length)throw Error('미완료 학생이 없습니다.');
   if(await HSMDialog.confirm(e.시험제목+' · 발송 시 미완료 학생에게 알림을 보낼까요?\n현재 '+users.length+'명 · '+users.map(s=>s.name).join(', ')))return sendReminder(k,true,users.map(s=>s.id));
   return;
  }
  if(a==='cancel')return cancelExam(k,e.시험제목);
  if(a==='delete')return deleteExam(k,e.시험제목);
  if(['low','all','select'].includes(a))return retake(e,a);
 }
 function start(){
  id('listGrade').innerHTML+=[...new Set(setupData.students.map(s=>s.grade))].sort().map(g=>'<option>'+esc(g)+'</option>').join('');
  estimate();home()
 }
 function on(key,fn){id(key).onclick=()=>Promise.resolve().then(fn).catch(fail)}
 on('quickNew',()=>openTab('createPanel'));on('homeRefresh',home);
 on('copyLast',()=>copy(exams.find(e=>e.출제방식!=='수행평가')?.시험ID));
 on('saveGroup',()=>preset('group'));on('dropGroup',()=>preset('group',true));
 on('saveTemplate',()=>preset('template'));on('removeTemplate',()=>preset('template',true));
 on('loadTemplate',()=>{const p=prefs.find(x=>x.key===val('templates'));if(!p)throw Error('설정을 선택하세요.');applySettings(p.value)});
 on('useGroup',async()=>{
  const p=prefs.find(x=>x.key===val('groups'));if(!p)throw Error('반을 선택하세요.');
  if(selectedStudentIds.size&&!await HSMDialog.confirm('현재 선택을 저장한 반으로 바꿀까요?'))return;
  clearAllStudents();for(const s of setupData.students)if(p.value.includes(s.studentId))selectedStudentIds.add(s.studentId);
  id('studentSearch').value='';id('onlySelected').checked=true;renderStudents();updateSelectedCount();
  if(p.value.length!==selectedStudentIds.size)showToast('현재 재원 중인 학생만 선택했습니다.');
 });
 id('onlySelected').onchange=()=>{if(id('onlySelected').checked)id('studentSearch').value='';renderStudents()};

 id('studentList').addEventListener('change',()=>{if(id('onlySelected').checked)renderStudents()});
 id('clearAllBtn').addEventListener('click',()=>{id('onlySelected').checked=false;renderStudents()});
 id('examForm').addEventListener('input',event=>{if(!event.target.closest('#studentSelectSection'))estimate()});
 id('examForm').addEventListener('change',event=>{if(!event.target.closest('#studentSelectSection'))estimate()});
 for(const k of ['listQuery','listState','listGrade'])id(k).oninput=()=>list();
 for(const k of ['statusQuery','statusFilter'])id(k).oninput=()=>{if(latest)status(latest)};
 document.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-hub]');if(b){b.disabled=true;action(b).catch(fail).finally(()=>b.disabled=false)}
  const book=ev.target.closest('[data-book]');
  if(book){const t=$$('.tabs .tab-btn').find(x=>x.textContent.includes(book.dataset.book));if(t)t.click();else showToast('교재 도구를 불러오는 중입니다. 잠시 후 다시 눌러주세요.')}
 });
 return {home,start,load,review,estimate,summary,confirmExam,overview,list,status,get exams(){return exams}};
})();
