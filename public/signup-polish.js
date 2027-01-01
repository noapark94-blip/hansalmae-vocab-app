(function () {
  'use strict';
  const screen = document.getElementById('signupScreen');
  if (!screen) return;
  const conceal = [];
  screen.querySelectorAll('[data-password-target]').forEach(function (button) {
    const input = document.getElementById(button.dataset.passwordTarget);
    if (!input) return;
    const label = button.getAttribute('aria-label').replace(/ 보기$/, '');
    function setVisible(visible) {
      input.type = visible ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(visible));
      button.setAttribute('aria-label', label + (visible ? ' 숨기기' : ' 보기'));
    }
    button.addEventListener('click', function () { setVisible(input.type === 'password'); });
    conceal.push(function () { setVisible(false); });
  });
  function hidePasswords() { conceal.forEach(function (hide) { hide(); }); }
  new MutationObserver(function () { if (screen.classList.contains('hidden')) hidePasswords(); })
    .observe(screen, {attributes:true, attributeFilter:['class']});
  window.addEventListener('pagehide', hidePasswords);
})();

/* Use the existing controls and submit handler for both steps. */
(function(){
 const root=document.getElementById('signupScreen');
 if(!root)return;
 const find=id=>document.getElementById(id);
 const name=find('signupStudentName'),grade=find('signupGrade'),code=find('signupCode'),submit=find('signupButton');
 const start=root.querySelector('label[for="signupStudentId"]');
 const label=root.querySelector('label[for="signupCode"]');
 const button=(text,id)=>{
   const el=document.createElement('button');
   el.type='button';el.textContent=text;el.dataset.hsmIconReady='1';
   if(id)el.id=id;
   return el;
 };
 const intro=document.createElement('div');
 intro.className='cien-step';
 intro.innerHTML='<img src="./icon-chick-512.png" alt=""><div><strong></strong><small></small></div>';
 root.querySelector('.brand-mark').remove();
 root.querySelector('.subtitle').replaceWith(intro);
 const group=document.createElement('div');
 group.className='cien-grades';group.setAttribute('role','group');group.setAttribute('aria-label','현재 학년');
 const sync=()=>{for(const b of group.children)b.setAttribute('aria-pressed',String(b.value===grade.value))};
 for(const opt of grade.options){
   if(!opt.value)continue;
   const b=button(opt.textContent);b.value=opt.value;
   b.onclick=()=>{grade.value=b.value;grade.dispatchEvent(new Event('change',{bubbles:true}))};
   group.append(b);
 }
 grade.addEventListener('change',sync);
 grade.hidden=true;grade.after(group);
 root.querySelector('label[for="signupGrade"]').htmlFor='';
 const next=button('다음','cienNext'),prev=button('이전 단계','cienPrev');
 const error=document.createElement('p');error.id='cienError';error.setAttribute('role','status');
 start.before(label,code,find('signupCodeHint'),error,next);
 submit.after(prev);
 for(let child=root.querySelector('label[for="signupStudentName"]');child&&child!==start;child=child.nextElementSibling)child.classList.add('cien-first');
 for(let child=start;child&&child!==prev.nextElementSibling;child=child.nextElementSibling)child.classList.add('cien-second');
 function step(n){
   root.dataset.step=String(n);error.textContent='';sync();
   intro.querySelector('strong').textContent=n===1?'학생 정보 · 1/2':'계정 설정 · 2/2';
   intro.querySelector('small').textContent=n===1?'이름과 학년, 가입코드를 입력해 주세요.':'로그인할 아이디와 비밀번호를 정해 주세요.';
 }
 function move(n){
   step(n);window.scrollTo(0,0);
   (n===1?name:find('signupStudentId')).focus({preventScroll:true});
 }
 next.onclick=()=>{
   if(!name.value.trim()){error.textContent='이름을 입력해 주세요.';name.focus()}
   else if(!grade.value){error.textContent='학년을 선택해 주세요.';group.firstElementChild.focus()}
   else if(!code.value.trim()){error.textContent='가입코드를 입력해 주세요.';code.focus()}
   else move(2);
 };
 code.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();next.click()}};
 prev.onclick=()=>move(1);
 root.addEventListener('input',()=>error.textContent='');
 grade.addEventListener('change',()=>error.textContent='');
 step(1);
 new MutationObserver(()=>{if(root.classList.contains('hidden')||root.dataset.step==='1')step(1)})
 .observe(root,{attributes:true,attributeFilter:['class']});
})();
