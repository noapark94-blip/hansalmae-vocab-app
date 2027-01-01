(()=>{
 const el=id=>document.getElementById(id),grade=el('reportGrade'),sort=el('reportSort'),note=el('reportNote'),list=el('reportList')
 const cache=new Map(),messages=[]
 let batch=0,rows=[]
 const preselect=[...grade.options].find(o=>o.value==='고1')
 if(preselect)grade.value='고1'
 function render(){
  const key=sort.value
  list.replaceChildren()
  let rank=0,prev=null
  rows.sort((a,b)=>b[key]-a[key]||a.name.localeCompare(b.name,'ko')).forEach((s,i)=>{
   if(s[key]!==prev)rank=i+1
   prev=s[key]
   const b=document.createElement('button');b.type='button';b.className='rankRow';b.dataset.hsmIconReady='1'
   for(const val of [rank,s.grade+' '+s.name,s.xp.toLocaleString('ko-KR')+' XP',s.points.toLocaleString('ko-KR')+' P','›']){
    const span=document.createElement('span');span.textContent=val;b.append(span)
   }
   b.onclick=()=>window.showStudentExamHistory(s.id);list.append(b)
  })
 }
 async function load(refresh=false){
  const seq=++batch,g=grade.value
  const alive=()=>batch===seq&&el('reportPanel').classList.contains('active')
  rows=[];render();note.textContent='학생 목록을 불러오고 있어요.'
  try{
   const {students}=await apiCall('teacherEnrollmentList')
   if(!alive())return
   const queue=students.filter(s=>!s.withdrawn_at&&(!g||g===s.grade)),total=queue.length
   let failed=0
   async function work(){
    while(alive()&&queue.length){
     const s=queue.shift(),hit=cache.get(s.id)
     try{
      let data=hit?.data
      if(refresh||!hit||Date.now()-hit.at>90000){
       const r=await apiCall('teacherStudyOverview',s.id)
       data={id:s.id,grade:s.grade,name:s.display_name,xp:Number(r.xp?.total_xp||0),points:Number(r.points||0)}
       cache.set(s.id,{data,at:Date.now()})
      }
      if(!alive())return
      rows.push(data)
     }catch{failed++}
     if(alive())note.textContent='학습 기록 조회 중 · '+(rows.length+failed)+' / '+total+'명'
    }
   }
   await Promise.all([work(),work()])
   if(!alive())return
   render()
   note.textContent=total?(failed?'조회 실패 '+failed+'명 제외 · 새로고침해 주세요. ':'')+'재원생 '+rows.length+'명 · 이름을 누르면 시험 기록이 열립니다.':'이 학년에 재원생이 없습니다.'
  }catch{if(alive())note.textContent='학생 정보를 불러오지 못했어요. 새로고침해 주세요.'}
 }
 grade.onchange=()=>load();sort.onchange=render;el('reportRefresh').onclick=()=>{cache.clear();load(true)}
 function notify(name,args,result){
  const label={teacherCreateExam:'시험 배정',teacherSendReminder:'미완료 알림',teacherRequestRecordRetakes:'재시험 지정'}[name]
  if(!label)return
  const p=args[0],e=window.Hub?.exams?.find(t=>t.시험ID===(p?.examId||p))
  const n=result?.targetCount??result?.count
  messages.unshift([label,p?.title||e?.시험제목,result?.message||((n!=null)?n+'명':'완료')].filter(Boolean).join(' · '))
  el('sessionNoticeLog').replaceChildren(...messages.slice(0,30).map(l=>{const p=document.createElement('p');p.textContent=l;return p}))
 }
 window.CienReport={load,notify}
})()
