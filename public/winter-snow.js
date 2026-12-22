(() => {
  const end = Date.parse('2027-01-01T00:00:00+09:00');
  if (Date.now() >= end || Date.now() < Date.parse('2026-12-22T00:00:00+09:00')) return;
  const layer = document.createElement('div');
  layer.id = 'cienSnow';
  layer.setAttribute('aria-hidden','true');
  const style = document.createElement('style');
  style.textContent = `
    #cienSnow {position:fixed;inset:0;overflow:hidden;pointer-events:none;user-select:none;z-index:90;contain:strict}
    body.hsm-launcher-open #cienSnow {z-index:4801}
    #cienSnow * {pointer-events:none}
    #cienSnow span {position:absolute;top:-22px;display:block;animation:cienFlurry linear infinite}
    #cienSnow .powder {background:radial-gradient(circle,#fff 15%,#b3dcff 55%,#8bbde800 73%);border-radius:50%}
    @keyframes cienFlurry {
      from {transform:translate3d(0,0,0)}
      35% {transform:translate3d(var(--sway),36vh,0) rotate(40deg)}
      68% {transform:translate3d(0,70vh,0) rotate(90deg)}
      to {transform:translate3d(var(--sway),calc(100vh + 48px),0) rotate(150deg)}
    }
    body:not(.hsm-launcher-open):has(:is(#testScreen,#teacherExamTakingScreen,#friendBattleScreen,#battleRoomScreen,#smartReviewScreen):not(.hidden)) #cienSnow,
    body:has(dialog[open]) #cienSnow, body.collection-open #cienSnow,
    #cienSnow[hidden] {display:none!important}
    @media print, (prefers-reduced-motion:reduce) {#cienSnow {display:none!important}}
  `;
  const count = Math.min(48, Math.max(24, Math.round(innerWidth/23)));
  for(let i=0;i<count;i++){
    const flake = document.createElement('span');
    const edge = i%4 < 2;
    const x = edge ? (i%2 ? 93 : 3) + (Math.random()-.5)*5 : 7+86*Math.random();
    const crystal = i%3 === 0;
    const size = (crystal ? 11 : 4) + Math.random()*5;
    const seconds = 10 + Math.random()*11;
    flake.style.cssText = 'left:'+x+'%;width:'+size+'px;height:'+size+'px;opacity:'+
      (edge ? .78 : .48)+';--sway:'+(x<50?1:-1)*(8+Math.random()*22)+'px;animation-duration:'+
      seconds+'s;animation-delay:'+(-seconds*(i+Math.random())/count)+'s';
    if(crystal){
      flake.innerHTML='<svg viewBox="-10 -10 20 20" width="100%" height="100%" fill="none" stroke="#79b9ea" stroke-width="1.5" stroke-linecap="round">'+
        [0,60,120,180,240,300].map(a=>'<path transform="rotate('+a+')" d="M0 0V-9 M-2.6 -6.8L0 -4.5L2.6 -6.8"/>').join('')+'</svg>';
    }else flake.className='powder';
    layer.append(flake);
  }
  let timer;
  function sync(){
    clearTimeout(timer);
    const remaining = end-Date.now();
    if(remaining<=0){
      layer.remove();
      style.remove();
      document.removeEventListener('visibilitychange',sync);
      window.removeEventListener('pageshow',sync);
      return;
    }
    layer.hidden = document.hidden;
    timer = setTimeout(sync, remaining);
  }
  document.head.append(style);
  document.body.append(layer);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pageshow',sync);
  sync();
})();
