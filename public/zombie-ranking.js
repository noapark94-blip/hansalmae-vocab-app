/* Endless records live alongside, and independently of, monthly study points. */
(()=>{
 const $=s=>document.querySelector(s), root=$('#zrPanel'),monthly=$('#zrMonthly'),modes=$('#zrModes');
 if(!root||!monthly||!modes)return;
 const style=document.createElement('style');
 style.textContent=`
 #zrPanel[hidden],#zrMonthly[hidden]{display:none!important}
 #mainApp #zrModes{display:flex;gap:clamp(10px,4vw,22px);border-bottom:1px solid #e6e9ef;margin-bottom:16px}
 #mainApp #zrModes button,#mainApp #zrFilters button{width:auto;min-height:0;border:0;border-radius:0;background:none;box-shadow:none;padding:0 0 13px;letter-spacing:-.6px;color:#727b8d;margin:0;font-size:clamp(15px,4.6vw,18px);font-weight:650}
 #mainApp #zrModes button[aria-pressed=true]{box-shadow:0 2.5px #25346b;color:#25346b;font-weight:800}
 #zrPanel article{background:linear-gradient(90deg,#182951 4%,#20305bed 35%,#202b5533 89%),url(./zombie/gate.webp) center 37%/cover;border-radius:16px;color:white;padding:18px;text-align:left;margin-bottom:14px}
 #zrPanel article b{display:block;font-weight:760;font-size:21px;margin-bottom:5px;letter-spacing:-.6px}
 #zrPanel article small{font-size:12px;color:#eef4ff;overflow-wrap:anywhere}
 #mainApp #rankingScreen #zrPanel .ranking-tabs{margin-bottom:10px}
 #zrFilters{display:flex;gap:clamp(7px,3vw,14px);align-items:center;margin:6px 0;flex-wrap:wrap}
 #mainApp #zrFilters button{font-size:14px;padding:10px 0;font-weight:600}
 #mainApp #zrFilters button[aria-pressed=true]{color:#25346b;font-weight:800}
 #zrFilters i{height:13px;width:1px;background:#e0e4ea}
 #mainApp #zrPanel select{border:none;background-color:#f4f6fa;color:#334570;padding:9px 10px;border-radius:10px;font-size:14px;margin:0}
 #mainApp #zrFilters select{margin-left:auto;width:auto;min-height:36px}
 #zrPanel .ranking-item{padding-block:12px;cursor:pointer}
 #zrPanel .ranking-name{font-size:15px;letter-spacing:-.5px}
 #zrPanel .ranking-detail{font-size:11px}
 #zrPanel .ranking-point{display:flex;flex-direction:column;align-items:center;gap:2px}
 #zrPanel .ranking-point span{font-size:11px}
 #zrPanel .ranking-item.ranking-first{padding-block:14px}
 #zrPanel p{font-size:12px;line-height:1.6;text-align:left;margin:8px 0 14px;color:#68738b;word-break:keep-all}
 #zrPanel .ranking-me{white-space:nowrap}
 #zrDetail{width:min(100%,440px);max-width:100%;max-height:90dvh;background:white;border-radius:26px;border:0;padding:26px 16px;text-align:center;color:#25346b;margin:auto;box-sizing:border-box}
 #zrDetail::backdrop{background:#131f3f63}
 @media(max-width:650px){#zrDetail{margin:auto auto 0;border-radius:26px 26px 0 0;padding-bottom:calc(22px + env(safe-area-inset-bottom))}}
 #zrDetail strong{font-size:21px;display:block;margin:9px auto;overflow-wrap:anywhere}
 #zrDetail small{font-size:13px;font-weight:650;color:#966920}
 #zrDetail .zrMembers{display:flex;margin:26px 0;justify-content:space-around}
 #zrDetail .zrMembers div{width:24%;font-size:12px;color:#58627b;overflow-wrap:anywhere}
 #zrDetail img{width:100%;aspect-ratio:1;object-fit:contain;display:block}
 @media(prefers-reduced-motion:no-preference){#zrDetail img,#zrPanel .ranking-first img{animation:zrHover 2s ease-in-out infinite}}
 @keyframes zrHover{50%{transform:translateY(-4px) rotate(3deg)}}
 #zrDetail .zrMembers b{display:block;font-size:14px;margin:10px 0 4px;color:#202a43}
 #zrDetail .zrStats{background:#f4f7fb;display:flex;border-radius:16px;padding:16px 0;margin-bottom:22px}
 #zrDetail .zrStats div{flex:1;color:#6a7386;font-size:12px}
 #zrDetail .zrStats b{color:#25346b;font-size:20px;display:block;margin-top:5px}
 #zrDetail button{display:block;width:100%;padding:14px 0;background:#25346b;color:white;border:0;border-radius:13px;font-size:16px;font-weight:650;margin:0}`;
 document.head.append(style);
 const detail=document.createElement('dialog');detail.id='zrDetail';document.body.append(detail);
 const esc=s=>String(s??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
 const button=(k,v,title,on,cls='')=>'<button type="button" data-hsm-icon-ready="1" data-'+k+'="'+v+'" aria-pressed="'+on+'" class="'+cls+(on?' active':'')+'">'+esc(title)+'</button>';
 let party=true,weekly=false,seats=4,source='',books=[],request=0,rows=[],owner='';
 const who=()=>String(currentStudent?.studentId||'');
 const fallback='./images/emblems/title-chick.webp';
 function avatar(m,i=0){
  let img=/^(\.\/images\/|https:\/\/)/.test(m.image||'')?m.image:fallback;
  img=window.hsmEmblemUrl_?.(img)||img;
  return '<img class="hsm-ranking-emblem" alt="" style="animation-delay:-'+i*.32+'s" src="'+esc(img)+'">';
 }
 for(const el of [root,detail])el.addEventListener('error',e=>{if(e.target.tagName==='IMG'&&e.target.getAttribute('src')!==fallback)e.target.src=fallback},true);
 const kind=()=>seats===1?(party?'웨이브':'정답 수'):party?'파티':'개인',period=()=>weekly?'주간':'역대';
 function openRow(r){
  if(!r||owner!==who())return;
  const stats=[['클리어 웨이브',r.waves],[party?'총 정답':'정답 수',r.correct],['정답률',r.accuracy+'%']];
  detail.innerHTML='<small>'+period()+' '+kind()+' '+r.rank+'위</small><strong id="zrName">'+esc(r.name)+'</strong><div class="zrMembers">'+r.members.map((m,i)=>'<div>'+avatar(m,i)+'<b>'+esc(m.name)+(m.me?' (나)':'')+'</b>'+m.correct+' / '+m.attempts+' 정답</div>').join('')+'</div><div class="zrStats">'+stats.map(([n,v])=>'<div>'+n+'<b>'+v+'</b></div>').join('')+'</div><button type="button" data-hsm-icon-ready="1">닫기</button>';
  detail.setAttribute('aria-labelledby','zrName');detail.querySelector('button').onclick=()=>detail.close();detail.showModal();
 }
 function row(r,i){
  const rank=r.rank,crown=rank===1?'<svg class="ranking-crown" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 7 5 4 4-7 4 7 5-4-2 12H5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>':'';
  return '<div role="button" tabindex="0" data-row="'+i+'" class="ranking-item'+(rank<=3?' top-three':'')+(rank===1?' ranking-first':'')+(r.mine?' ranking-self':'')+'"><div class="ranking-medal">'+crown+'<span class="ranking-position ranking-position-'+rank+'">'+rank+'</span></div><div class="hsm-ranking-emblem-wrap">'+avatar(r.members[0])+'</div><div class="ranking-info"><div class="ranking-name">'+esc(r.name)+(r.mine?'<span class="ranking-me">'+(party&&seats!==1?'우리':'나')+'</span>':'')+'</div><div class="ranking-level-title">'+(party?'총 정답 '+r.correct+'개':r.waves+' 웨이브 클리어')+'</div><div class="ranking-detail">정답률 '+r.accuracy+'%</div></div><div class="ranking-point"><strong>'+r.score+'</strong><span>'+(party?'웨이브':'정답')+'</span></div></div>';
 }
 function controls(){
  const tabs=books.length<=3?'<div class="ranking-tabs">'+books.map((b,i)=>button('book',i,b.title.replace(/단어\s*DB$/i,''),b.id===source,'ranking-tab')).join('')+'</div>':'<select aria-label="단어장" id="zrBook">'+books.map((b,i)=>'<option value="'+i+'" '+(b.id===source?'selected':'')+'>'+esc(b.title)+'</option>').join('')+'</select>';
  root.innerHTML='<article><b>무한 웨이브</b><small>끝없이 몰려오는 좀비에 도전하세요!</small></article>'+tabs+'<div id="zrFilters">'+button('party',0,seats===1?'정답 수':'개인',!party)+button('party',1,seats===1?'웨이브':'파티',party)+'<i></i>'+button('week',1,'주간',weekly)+button('week',0,'역대',!weekly)+'<select id="zrSeats" aria-label="참가 인원">'+[1,2,3,4].map(n=>'<option value="'+n+'" '+(n===seats?'selected':'')+'>'+n+'인</option>').join('')+'</select></div><p>'+(party?(seats===1?'최고 클리어 웨이브':'전원이 참여한 최고 클리어 웨이브'):'한 판 최다 정답 수')+' · 동점 시 '+(party&&seats!==1?'파티 전체 ':'')+'정답률 순'+(weekly?'<br>매주 월요일 0시 기준 (한국 시간)':'')+'</p><div id="zrList" class="ranking-list" aria-live="polite">순위를 불러오는 중…</div>';
 }
 async function load(reset=false){
  const key=++request,account=who();
  if(reset||account!==owner){books=[];root.textContent='단어장을 불러오는 중…'}
  if(account!==owner)source='';
  owner=account;rows=[];let ok=false;
  const valid=()=>key===request&&!root.hidden&&account===who();
  try{
   if(!books.length){
    const catalog=await window.hsmZombieRanking_();if(!valid())return;
    const idx=b=>['중등','고등','수능'].findIndex(s=>b.title.startsWith(s));
    books=catalog.slice().sort((a,b)=>(idx(a)<0?3:idx(a))-(idx(b)<0?3:idx(b)));
    if(!books.length){root.textContent='선택할 단어장이 없어요.';return}
    if(!books.some(b=>b.id===source))source=(books.find(b=>idx(b)===['middle','high','csat'].indexOf(currentRankingCategory))||books[0]).id;
   }
   controls();
   const data=await window.hsmZombieRanking_({source,seats,party,weekly});if(!valid())return;
   rows=seats===1?data.map(r=>({...r,name:r.members[0].name})):data;$('#zrList').innerHTML=rows.length?rows.map(row).join(''):'<div class="ranking-empty">아직 '+seats+'인 '+kind()+' 기록이 없어요.<br>무한 웨이브에 도전해 보세요!</div>';
   ok=true;
  }catch(e){
   if(valid())(root.querySelector('#zrList')||root).innerHTML='<p>순위를 불러오지 못했어요.</p><button data-retry="1">다시 시도</button>';
  }finally{
   if(valid())window.dispatchEvent(new CustomEvent('hsm:ranking-refreshed',{detail:{ok}}));
  }
 }
 modes.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const z=b===modes.lastElementChild;
  if(z===!root.hidden)return;
  ++request;root.hidden=!z;monthly.hidden=z;
  for(const n of modes.children)n.setAttribute('aria-pressed',String(n===b));
  if(z)load(true);else{root.replaceChildren();showRankingHome()}
 };
 root.onclick=e=>{
  const b=e.target.closest('button,[data-row]');if(!b)return;
  const d=b.dataset;
  if(d.row!=null)return openRow(rows[+d.row]);
  if(d.party!=null)party=d.party==='1';
  if(d.week!=null)weekly=d.week==='1';
  if(d.book!=null)source=books[+d.book].id;
  load(!!d.retry);
 };
 root.onkeydown=e=>{if(e.target.matches('[data-row]')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}};
 root.onchange=e=>{if(e.target.id==='zrSeats')seats=+e.target.value;else if(e.target.id==='zrBook')source=books[+e.target.value].id;else return;load()};
 window.hsmRefreshZombieRanking_=()=>{if(root.hidden)return false;window.scrollTo(0,0);load(true);return true};
})();
