'use strict';
let enrollmentStudents = [];
const enrollmentList = document.getElementById('enrollmentList');
const enrollmentMessage = document.getElementById('enrollmentMessage');
const enrollmentDetail = document.getElementById('enrollmentDetail');
const enrollmentStatus = document.getElementById('enrollmentStatus');
const enrollmentQuery = document.getElementById('enrollmentQuery');

async function loadEnrollment() {
  enrollmentMessage.textContent = '학생 목록을 불러오는 중입니다…';
  enrollmentList.replaceChildren();
  try {
    const result = await apiCall('teacherEnrollmentList');
    enrollmentStudents = result.students;
    renderEnrollment();
  } catch (error) {
    enrollmentStudents = [];
    enrollmentMessage.textContent = error.message;
  }
}

function renderEnrollment() {
  const keyword = enrollmentQuery.value.trim().toLowerCase();
  const withdrawn = enrollmentStatus.value === 'withdrawn';
  const students = enrollmentStudents.filter(student =>
    Boolean(student.withdrawn_at) === withdrawn &&
    [student.grade, student.display_name, student.student_id].join(' ').toLowerCase().includes(keyword));
  enrollmentMessage.textContent = students.length ? students.length + '명' : '표시할 학생이 없습니다.';
  enrollmentList.replaceChildren();
  for (const student of students) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'outline-btn';
    button.textContent = [student.grade, student.display_name, student.student_id].join(' · ');
    button.onclick = () => showEnrollmentDetail(student);
    enrollmentList.append(button);
  }
}

function showEnrollmentDetail(student) {
  const withdraw = !student.withdrawn_at;
  const action = withdraw ? '퇴원 처리' : '재등록';
  const label = [student.grade, student.display_name].filter(Boolean).join(' ');
  enrollmentDetail.innerHTML = '<div class="tr-dialog-head"><h2></h2><button type="button" aria-label="닫기">×</button></div>' +
    '<p class="student-id"></p><p class="enrollment-note"></p><button type="button" class="outline-btn">시험 기록 보기</button> ' +
    '<button type="button" class="primary-btn"></button><p role="status"></p>';
  const [close, history, change] = enrollmentDetail.querySelectorAll('button');
  enrollmentDetail.querySelector('h2').textContent = label;
  enrollmentDetail.querySelector('.student-id').textContent = '아이디 ' + student.student_id;
  enrollmentDetail.querySelector('.enrollment-note').textContent = withdraw
    ? '퇴원하면 앱 이용과 기존 시험 배정이 종료됩니다. 제출한 시험 기록은 보관됩니다.'
    : '퇴원일 ' + new Date(student.withdrawn_at).toLocaleDateString('ko-KR', {timeZone:'Asia/Seoul'}) +
      ' · 재등록하면 같은 아이디로 로그인할 수 있습니다. 필요한 시험은 새로 배정해주세요.';
  close.onclick = () => enrollmentDetail.close();
  history.onclick = () => { enrollmentDetail.close(); window.showStudentExamHistory(student.id); };
  const summary=document.createElement('div');summary.className='hub-profile';summary.textContent='학습 기록을 불러오는 중입니다.';
  const reset=document.createElement('button');reset.type='button';reset.className='outline-btn';reset.textContent='비밀번호 초기화';
  reset.onclick=()=>{enrollmentDetail.close();resetStudentPassword(student.student_id,student.display_name)};
  if(!withdraw)reset.hidden=true;
  enrollmentDetail.append(summary,reset);
  enrollmentDetail.append(enrollmentDetail.querySelector('.enrollment-note'),change);
  Hub.overview(student,summary).catch(e=>summary.textContent=e.message);
  change.textContent = action;
  change.onclick = () => {
    enrollmentDetail.querySelector('h2').textContent = label + ' 학생을 ' + action + '할까요?';
    history.hidden = true;reset.hidden=true;summary.hidden=true;
    close.textContent = '취소';
    change.textContent = action + ' 확정';
    change.onclick = async () => {
      change.disabled = true;
      try {
        await apiCall('teacherChangeEnrollment', {id:student.id, withdraw});
      } catch (error) {
        enrollmentDetail.querySelector('[role="status"]').textContent = error.message;
        change.disabled = false;
        return;
      }
      enrollmentDetail.close();
      selectedStudentIds.delete(String(student.student_id));
      clearTeacherReadCache();
      await loadEnrollment();
      try {
        setupData = await apiCall('teacherGetSetupData');
        renderSetupData();
        showToast(action + '했습니다.');
      } catch (error) {
        showToast(action + '했습니다. 출제 명단은 화면을 새로고침해주세요.', 'error');
      }
    };
  };
  enrollmentDetail.showModal();
}
enrollmentQuery.oninput = renderEnrollment;
enrollmentStatus.onchange = renderEnrollment;
