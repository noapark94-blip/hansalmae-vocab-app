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
 #zrPanel{container-type:inline-size;color:#202e51;text-align:left}
 #zrPanel *{box-sizing:border-box;min-width:0}
 #zrPanel article{margin:12px 0;padding:16px;background-image:linear-gradient(90deg,#121f45 4%,#182950eb 47%,#18295055),url(./zombie/gate.webp)}
 #zrPanel article b{font-size:23px;margin:5px 0;color:white}
 #zrPanel article small{font-weight:600;line-height:1.6}
 #zrPanel .zrGroup{display:flex;padding:3px;gap:3px;border-radius:13px;background:#eff2f7;margin:7px 0}
 #zrPanel button{font:inherit;cursor:pointer;margin:0;box-shadow:none;border:none;background:none;color:#56637c;letter-spacing:-.35px;word-break:keep-all}
 #zrPanel .zrGroup button{flex:1;font-size:14px;font-weight:700;border-radius:10px;padding:7px 2px;min-height:39px;height:auto;width:auto}
 #zrPanel .zrGroup [aria-pressed=true]{background:white;color:#25346b;box-shadow:0 1px 4px #14204120}
 #zrPanel .zrBooks [aria-pressed=true]{background:#26376c;color:white}
 #zrPanel .zrGroup.zrBooks{flex-wrap:wrap}
 #zrPanel .zrBooks button{flex:1 0 26%;overflow-wrap:anywhere}
 #zrPanel .zrHead{display:flex;align-items:center;justify-content:space-between;gap:5px;margin:13px 0 6px}
 #zrPanel .zrHead b{font-size:15px}
 #zrPanel .zrHead button,#zrPanel .zrLink{background:#edf2fe;color:#284886;font-size:13px;font-weight:700;padding:10px;border-radius:11px;min-height:38px;width:auto}
 #zrPanel p{font-size:12px;line-height:1.6;color:#596982;margin:6px 0 12px;word-break:keep-all}
 #zrPanel .zrNotice,#zrPanel .zrEmpty{padding:14px;background:#f3f6fb;border-radius:14px;font-size:13px;line-height:1.6;overflow-wrap:anywhere}
 #zrPanel .zrNotice{border-left:3px solid #f1ad4f;margin:9px 0}
 #zrPanel .zrEmpty{text-align:center;padding:22px 10px}
 #zrPanel .zrLink{margin:5px 3px;background:#fff;border:1px solid #ccd6e9}
 #zrPanel .zrRow{display:grid;grid-template-columns:30px minmax(0,1fr) 60px;align-items:center;gap:6px;width:100%;text-align:left;border:1px solid #e2e7f2;border-radius:15px;padding:12px 7px;margin:8px 0;height:auto;white-space:normal;background:white}
 #zrPanel .zrRow.mine{border-color:#718dc9;background:#f5f8ff}
 #zrPanel .zrPlace{overflow-wrap:anywhere;text-align:center;font-weight:800;font-size:14px;color:#425271;font-variant-numeric:tabular-nums}
 #zrPanel .zrFirst{color:#805008;background:#ffedb9;border-radius:10px;line-height:31px}
 #zrPanel .zrTeam{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 4px}
 #zrPanel .zrPlayer{display:flex;align-items:center;gap:3px}
 #zrPanel .zrPlayer:only-child{grid-column:1/-1}
 #zrPanel .zrPlayer b{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px;color:#1b2946;font-weight:700}
 #zrPanel .zrPlayer.self b{color:#224bb4;text-decoration:underline;text-underline-offset:3px}
 #zrPanel .zrPlayer img{display:block;flex:none;width:24px;height:24px;object-fit:contain;max-width:none}
 #zrPanel .zrBadges,#zrDetail .zrBadges{display:flex;grid-column:1/-1;gap:5px;flex-wrap:wrap;min-width:0}
 #zrDetail .zrBadges{justify-content:center;font-size:13px}
 #zrPanel .zrBadges{font-size:11.5px}
 #zrPanel .zrBadges span,#zrDetail .zrBadges span{padding:3px 8px;line-height:1.4;background:#e4edff;color:#254987;border-radius:8px;font-weight:700;overflow-wrap:anywhere}
 #zrPanel .zrBadges span+span,#zrDetail .zrBadges span+span{background:#fff0d6;color:#854606}
 #zrPanel .zrMetric{grid-column:1/-1;font-size:11.5px;color:#5e6b83;line-height:1.45}
 #zrPanel .zrScore{font-size:11px;color:#60718d;text-align:center}
 #zrPanel .zrScore b{overflow-wrap:anywhere;display:block;font-size:21px;color:#20366d;line-height:1.25}
 #zrPanel .zrRow:focus-visible{outline:3px solid #859ede}
 #zrDetail .zrMembers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:17px 0}
 #zrDetail .zrMembers div{width:auto;min-width:0;background:#f5f7fb;border-radius:14px;padding:10px 3px;line-height:1.55}
 #zrDetail .zrMembers div:only-child{grid-column:1/-1}
 #zrDetail .zrMembers img{height:52px;width:52px;margin:auto}
 #zrDetail .zrMembers b{overflow-wrap:anywhere;white-space:normal;margin:4px 0}
 #zrDetail{overflow-y:auto;overscroll-behavior:contain}
 @container(max-width:295px){#zrPanel .zrTeam{grid-template-columns:1fr}#zrPanel .zrRow{grid-template-columns:26px minmax(0,1fr) 50px;gap:4px}#zrPanel .zrHead b{font-size:13px}}
 @media(prefers-reduced-motion:no-preference){#zrPanel .zrPlayer img{animation:zrHover 3s ease-in-out infinite}}
 #zrDetail button{display:block;width:100%;padding:14px 0;background:#25346b;color:white;border:0;border-radius:13px;font-size:16px;font-weight:650;margin:0}`;
 document.head.append(style);
 const detail=document.createElement('dialog');detail.id='zrDetail';document.body.append(detail);
 const esc=s=>String(s??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
 const button=(k,v,title,on,cls='')=>'<button type="button" data-hsm-icon-ready="1" data-'+k+'="'+v+'" aria-pressed="'+on+'" class="'+cls+(on?' active':'')+'">'+esc(title)+'</button>';
 let weekly=false,seats=1,source='',books=[],request=0,rows=[],owner='';
 const who=()=>String(currentStudent?.studentId||'');
 const fallback='./images/emblems/title-chick.webp';
 function avatar(m,i=0){
  let img=/^(\.\/images\/|https:\/\/)/.test(m.image||'')?m.image:fallback;
  img=window.hsmEmblemUrl_?.(img)||img;
  return '<img class="zrEmblem" loading="lazy" alt="" style="animation-delay:-'+i*.32+'s" src="'+esc(img)+'">';
 }
 for(const el of [root,detail])el.addEventListener('error',e=>{if(e.target.tagName==='IMG'&&e.target.getAttribute('src')!==fallback)e.target.src=fallback},true);
 const kind=()=>seats===1?'개인':seats+'인 파티',period=()=>weekly?'이번 주':'역대';
 const short=b=>b.title.replace(/단어\s*DB$/i,'');
 const levels=['쉬움','보통','어려움','지옥'];
 const difficulty=r=>Number.isInteger(r.difficulty)&&levels[r.difficulty]||'난이도 미기록';
 function badges(r){
  const book=short(books.find(b=>b.id===source));
  return '<span class="zrBadges"><span>'+esc(book)+'</span><span>'+difficulty(r)+'</span></span>';
 }
 function openRow(r){
  if(!r||owner!==who())return;
  const stats=[['웨이브',r.waves],['총 정답',r.correct],['정답률',r.accuracy+'%']];
  detail.innerHTML='<small>'+period()+' · '+kind()+' · '+esc(r.played)+'</small><strong id="zrName">'+r.rank+'위 전투 기록</strong>'+badges(r)+'<div class="zrMembers">'+r.members.map((m,i)=>'<div>'+avatar(m,i)+'<b>'+esc(m.name)+(m.me?' (나)':'')+'</b>'+m.correct+' / '+m.attempts+' 정답<br>정답률 '+(100*m.correct/m.attempts).toFixed(1)+'%'+(seats>1?'<br>팀 정답 기여도 '+(r.correct?(100*m.correct/r.correct).toFixed(1)+'%':'–'):'')+'</div>').join('')+'</div><div class="zrStats">'+stats.map(([n,v])=>'<div>'+n+'<b>'+v+'</b></div>').join('')+'</div><button type="button" data-hsm-icon-ready="1">닫기</button>';
  detail.setAttribute('aria-labelledby','zrName');detail.querySelector('button').onclick=()=>detail.close();detail.showModal();
 }
 function row(r,i){
  const members=r.members.map((m,j)=>'<span class="zrPlayer '+(m.me?'self':'')+'">'+avatar(m,j)+'<b>'+esc(m.name)+'</b></span>').join('');
  return '<button type="button" data-hsm-icon-ready="1" data-row="'+i+'" class="zrRow '+(r.mine?'mine':'')+'"><span class="zrPlace '+(r.rank===1?'zrFirst':'')+'">'+r.rank+'위</span><span class="zrTeam">'+badges(r)+members+'<span class="zrMetric">'+(r.mine?(seats===1?'나':'우리 팀')+' · ':'')+'정답 '+r.correct+'개 · '+r.accuracy+'%</span></span><span class="zrScore"><b>'+r.waves+'</b>웨이브</span></button>';
 }
 function group(title,items,cls=''){return '<div class="zrGroup '+cls+'" role="group" aria-label="'+title+'">'+items.join('')+'</div>'}
 function controls(){
  root.innerHTML='<article id="zrBest"><small>무한 웨이브 · '+period()+'</small><b>기록 확인 중…</b></article>'+
   group('단어장',books.map((b,i)=>button('book',i,short(b),b.id===source)),'zrBooks')+
   group('참가 인원',[1,2,3,4].map(n=>button('seats',n,n===1?'1인 개인':n+'인',n===seats)))+
   group('기간',[button('week',1,'이번 주',weekly),button('week',0,'역대',!weekly)])+
   '<div class="zrHead"><b>'+kind()+' 순위</b>'+button('retry',1,'새로고침',false)+'</div><p>무한 웨이브만 집계해요. '+(seats>1?'모두 한 문제 이상 풀어야 하며, 첫 퇴장 전까지 함께 깬 웨이브를 기록해요. 같은 멤버는 최고 기록 한 건만 표시해요. ':'최고 기록 한 건만 표시해요. ')+'동점이면 정답률순이에요.'+(weekly?' 매주 월요일 0시부터 집계해요.':'')+'</p><div id="zrList" aria-live="polite">순위를 불러오는 중…</div>';
 }
 function paint(data){
  rows=data.rows;
  const best=rows.find(r=>r.mine),last=data.recent;
  const book=esc(short(books.find(b=>b.id===source)));
  $('#zrBest').innerHTML='<small>'+book+(best?' · '+difficulty(best):'')+' · '+kind()+' · '+period()+' 내 최고 기록</small><b>'+(best?best.waves+' 웨이브　'+best.rank+'위':'무한 웨이브')+'</b><small>'+(best?(seats>1?'팀 ':'')+'정답 '+best.correct+'개 · 정답률 '+best.accuracy+'%':last?'내 기록의 집계 상태를 확인하세요.':'아직 내 순위가 없어요.')+'</small>';
  let notice='';
  if(last){
   const msg=last.state==='review'?'기록 확인 중이거나 순위 집계에서 제외됐어요.':last.state==='partial'?'참여 기록이 '+last.participants+'/'+seats+'명만 확인돼 파티 순위에 반영되지 않았어요.':last.teamWaves<last.waves?'함께 깬 '+last.teamWaves+'웨이브까지 파티 기록에 반영돼요.':'';
   if(msg)notice='<div class="zrNotice">내 기록 '+last.waves+'웨이브 · 정답 '+last.correct+'개<br>'+msg+'</div>';
  }
  const links=data.other.map(n=>button('seats',n,n+'인 기록 보기',false,'zrLink')).join('');
  $('#zrList').innerHTML=notice+(rows.length?rows.map(row).join(''):'<div class="zrEmpty"><b>'+book+' · '+kind()+' 순위가 아직 없어요.</b><p>'+(links?'같은 단어장에 다른 인원수의 기록이 있어요.':'무한 웨이브에서 기록을 남겨 보세요.')+'</p>'+links+(weekly?button('week',0,'역대 기록 보기',false,'zrLink'):'')+'</div>');
 }
 let preferRecent=true;
 async function load(reset=false){
  const key=++request,account=who();
  if(account!==owner){source='';weekly=false;preferRecent=true;books=[];if(detail.open)detail.close()}
  if(reset||!books.length){books=[];root.textContent='단어장을 불러오는 중…'}
  owner=account;rows=[];let ok=false;
  const valid=()=>key===request&&!root.hidden&&account===who();
  try{
   if(!books.length){
    const {catalog,recent}=await window.hsmZombieBoard_({catalog:true});if(!valid())return;
    const idx=b=>['중등','고등','수능'].findIndex(s=>b.title.startsWith(s));
    books=catalog.slice().sort((a,b)=>(idx(a)<0?3:idx(a))-(idx(b)<0?3:idx(b)));
    if(!books.length){root.textContent='선택할 수 있는 단어장이 없어요.';return}
    if(preferRecent&&recent&&books.some(b=>b.id===recent.source)){source=recent.source;seats=recent.seats}
    preferRecent=false;
    if(!books.some(b=>b.id===source))source=(books.find(b=>idx(b)===['middle','high','csat'].indexOf(currentRankingCategory))||books[0]).id;
   }
   controls();
   const data=await window.hsmZombieBoard_({source,seats,weekly});if(!valid())return;
   paint(data);ok=true;
  }catch(e){
   if(valid()){root.innerHTML='<p>순위를 불러오지 못했어요.</p>'+button('retry',1,'다시 시도',false,'zrLink')}
  }finally{if(valid())window.dispatchEvent(new CustomEvent('hsm:ranking-refreshed',{detail:{ok}}))}
 }
 window.hsmZombiePlayed_=()=>{preferRecent=true;weekly=false};
 modes.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const z=b===modes.lastElementChild;
  if(z===!root.hidden)return;
  ++request;root.hidden=!z;monthly.hidden=z;
  for(const n of modes.children)n.setAttribute('aria-pressed',String(n===b));
  if(z)load(true);else{root.replaceChildren();showRankingHome()}
 };
 root.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.row!=null)return openRow(rows[+d.row]);
  if(d.seats!=null)seats=+d.seats;
  if(d.week!=null)weekly=d.week==='1';
  if(d.book!=null)source=books[+d.book].id;
  load(!!d.retry);
 };
 window.hsmRefreshZombieRanking_=()=>{if(root.hidden)return false;window.scrollTo(0,0);load(true);return true};
})();
