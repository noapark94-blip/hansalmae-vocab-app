// Authenticated teacher records, bounded exam pages and paginated child rows.
const GRADES = ['중1','중2','중3','고1','고2','고3'];
export function recordGrade(p:any,year=Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Seoul',year:'numeric'}).format(new Date()))) {
  const grades=[...GRADES,'졸업'],i=grades.indexOf(String(p?.base_grade||'').replace(/\s/g,''));
  return i<0||!p?.base_year?p?.base_grade||'':grades[Math.min(i+Math.max(year-Number(p.base_year),0),6)];
}
export async function allRecordRows(query: () => any) {
  const rows: any[] = [];
  for (let from=0;;from+=500) {
    const {data,error}=await query().range(from,from+499);
    if(error) throw error;
    rows.push(...(data||[]));
    if((data||[]).length<500) return rows;
  }
}
export function summarizeRecord(assignment: any, results: any[], exam: any, now=Date.now()) {
  const sorted=[...results].sort((a,b)=>Date.parse(a.submitted_at)-Date.parse(b.submitted_at)||a.attempt-b.attempt||String(a.id).localeCompare(String(b.id)));
  const first=sorted[0], latest=sorted.at(-1);
  const cutoff=Number(assignment.passing_score_snapshot ?? exam.passing_score);
  const passed=sorted.some(r=>Number(r.score)>=Number(r.raw_result?.passingScore ?? cutoff));
  const requested=!!assignment.retake_requested_at && (!latest || Date.parse(assignment.retake_requested_at)>Date.parse(latest.submitted_at));
  const state=exam.status==='cancelled'?'cancelled':exam.status==='closed'&&!passed?'closed':assignment.status==='in_progress'?'progress':requested?'retake':passed?'passed':latest?'failed':'missing';
  return {examId:exam.id,userId:assignment.user_id,state,passed,requested,
    firstScore:first?Number(first.score):null,latestScore:latest?Number(latest.score):null,
    latestAt:latest?.submitted_at||null,attempts:sorted.length,passingScore:cutoff,
    grade:assignment.assigned_grade||recordGrade(assignment.profiles),gradeEstimated:!assignment.assigned_grade,
    overdue:['missing','failed','retake','progress'].includes(state)&&!!exam.ends_at&&Date.parse(exam.ends_at)<now,
    retakeEligible:assignment.profiles?.enabled!==false&&exam.status==='active'&&assignment.status==='completed'&&!!latest};
}
export async function examRecords(admin:any, action:string, payload:any={}) {
  if(action==='teacherRequestRecordRetakes') {
    const ids=Array.isArray(payload.userIds)?[...new Set(payload.userIds)]:[];
    if(!ids.length||ids.length>500) throw new Error('재시험 대상 학생을 선택해주세요.');
    const {data:eligible,error:checkError}=await admin.from('exam_assignments').select('user_id,profiles!inner(enabled)').eq('exam_id',payload.examId).eq('status','completed').eq('profiles.enabled',true).in('user_id',ids);
    if(checkError)throw checkError;
    if(eligible.length!==ids.length)throw Error('대상 학생의 상태가 변경됐습니다. 새로고침 후 확인해주세요.');
    const {data,error}=await admin.rpc('request_exam_record_retakes',{p_exam_id:payload.examId,p_user_ids:ids,p_deadline:payload.deadline||null});
    if(error)throw error;
    return {...data,message:data.count+"명에게 재시험을 지정했습니다."};
  }
  if(action==='teacherGetRecordHistory') {
    if(!payload.userId)throw new Error('학생을 선택해주세요.');
    const {data:student,error}=await admin.from('profiles').select('id,student_id,display_name,base_grade,base_year').eq('id',payload.userId).eq('role','student').single();
    if(error)throw error;
    const page=Math.max(0,Math.floor(Number(payload.page)||0));
    let q=admin.from('test_results').select('id,teacher_exam_id,score,points,attempt,submitted_at,correct_count,question_count,raw_result,teacher_exams(title,passing_score)',{count:'exact'})
      .eq('user_id',payload.userId).eq('test_kind','teacher');
    if(payload.examId)q=q.eq('teacher_exam_id',payload.examId);
    const {data,error:historyError,count}=await q.order('submitted_at',{ascending:false}).order('id').range(page*20,page*20+19);
    if(historyError)throw historyError;
    const {data:logs,error:xpError}=data?.length?await admin.from('experience_logs').select('test_id,earned_xp').eq('user_id',payload.userId).in('test_id',data.map((x:any)=>x.id)):{data:[],error:null};
    if(xpError)throw xpError;
    return {success:true,student,results:(data||[]).map((r:any)=>({...r,xp:(logs||[]).find((l:any)=>l.test_id===r.id)?.earned_xp??0})),hasMore:(page+1)*20<(count||0)};
  }
  const grade=GRADES.includes(payload.grade)?payload.grade:'고1';
  const page=Math.max(0,Math.floor(Number(payload.page)||0));
  let startDate=null,endDate=null;
  if(payload.month) {
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(payload.month))throw new Error('출제월을 확인해주세요.');
    const [y,m]=payload.month.split('-').map(Number);
    startDate=new Date(Date.UTC(y,m-1,1,-9)).toISOString();endDate=new Date(Date.UTC(y,m,1,-9)).toISOString();
  }
  const {data:examPage,error}=await admin.rpc('teacher_record_exam_page',{p_grade:grade,p_start:startDate,p_end:endDate,p_page:page});
  if(error)throw error;
  const exams=examPage.exams||[],count=examPage.count||0;
  const ids=(exams||[]).map((e:any)=>e.id);
  const [students,assignments,results]=await Promise.all([
    allRecordRows(()=>admin.from('profiles').select('id,student_id,display_name,base_grade,base_year').eq('role','student').eq('enabled',true).order('id')),
    ids.length?allRecordRows(()=>admin.from('exam_assignments').select('*,profiles(student_id,display_name,base_grade,base_year,enabled)').in('exam_id',ids).order('exam_id').order('user_id')):[],
    ids.length?allRecordRows(()=>admin.from('test_results').select('id,user_id,teacher_exam_id,score,attempt,submitted_at,raw_result->passingScore').eq('test_kind','teacher').in('teacher_exam_id',ids).order('id')):[]
  ]);
  const resultMap=new Map<string,any[]>();
  for(const r of results){const key=r.teacher_exam_id+':'+r.user_id;const a=resultMap.get(key)||[];a.push({...r,raw_result:{passingScore:r.passingScore}});resultMap.set(key,a);}
  const studentMap=new Map(students.filter((s:any)=>recordGrade(s)===grade).map((s:any)=>[s.id,s]));
  const cells:any[]=[];
  for(const a of assignments) {
    if((a.assigned_grade||recordGrade(a.profiles))!==grade)continue;
    if(!studentMap.has(a.user_id))studentMap.set(a.user_id,{id:a.user_id,...a.profiles});
    const e=exams.find((e:any)=>e.id===a.exam_id);
    cells.push(summarizeRecord(a,resultMap.get(a.exam_id+':'+a.user_id)||[],e));
  }
  const relevant=new Set(cells.map(c=>c.examId));
  return {success:true,grade,students:[...studentMap.values()],exams:(exams||[]).filter((e:any)=>relevant.has(e.id)),cells,page,hasMore:(page+1)*20<(count||0),pageCount:Math.ceil((count||0)/20)};
}
