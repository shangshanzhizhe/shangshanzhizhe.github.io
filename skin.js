/* Skin switch: standard <-> cyberpunk. Runs in <head> so the page never flashes the wrong skin. */
(function(){
  var root=document.documentElement, KEY='skin';
  function get(){try{return localStorage.getItem(KEY)}catch(e){return null}}
  /* leaving the cyberpunk skin removes the video player, which stops the music */
  function stopTrack(){
    var p=document.querySelectorAll('.np-player');
    for(var i=0;i<p.length;i++){if(p[i]._orig!=null&&p[i].querySelector('iframe')){p[i].innerHTML=p[i]._orig}}
  }
  function apply(on){
    if(on){root.setAttribute('data-skin','cyber');root.setAttribute('data-theme','dark')}
    else{root.removeAttribute('data-skin');root.removeAttribute('data-theme');stopTrack()}
    var b=document.querySelectorAll('.skin-btn');
    for(var i=0;i<b.length;i++){b[i].setAttribute('aria-pressed',on?'true':'false');b[i].textContent=on?'Standard':'Cyberpunk'}
  }
  apply(get()==='cyber');
  document.addEventListener('DOMContentLoaded',function(){
    apply(get()==='cyber');
    document.addEventListener('click',function(e){
      var t=e.target.closest?e.target.closest('.skin-btn'):null; if(!t)return;
      var on=root.getAttribute('data-skin')!=='cyber';
      try{localStorage.setItem(KEY,on?'cyber':'std')}catch(err){}
      root.classList.add('skin-switching'); apply(on);
      setTimeout(function(){root.classList.remove('skin-switching')},520);
    });
  });
})();

/* Easter eggs. They only exist in the cyberpunk skin. */
(function(){
  var root=document.documentElement;
  function cyber(){return root.getAttribute('data-skin')==='cyber'}
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  function toast(msg){
    var t=document.createElement('div'); t.className='cy-toast'; t.setAttribute('role','status'); t.textContent=msg;
    document.body.appendChild(t); setTimeout(function(){t.classList.add('out')},3200); setTimeout(function(){t.remove()},3800);
  }
  /* 1. Console greeting for people who open dev tools */
  var greeted=false;
  function greet(){
    if(greeted||!cyber())return; greeted=true;
    try{console.log('%c 5\u2032-ATG  WELCOME, NETRUNNER  TAA-3\u2032 ','background:#fcee0a;color:#000;font:700 14px monospace;padding:4px 8px');
    console.log('%cEggs on this page: type "flip", type "ant", try the Konami code, tap the name in the nav five times, and leave the tab for a while.','color:#00f0ff;font:12px monospace')}catch(e){}
  }
  /* 2. Ant swarm */
  function swarm(){
    if(!cyber())return; toast('> colony.exe: supergene haplotype Sp detected');
    if(reduce)return;
    for(var i=0;i<24;i++){(function(i){
      var a=document.createElement('span'); a.className='cy-ant'; a.textContent='\uD83D\uDC1C';
      a.style.top=(8+Math.random()*84)+'vh'; a.style.fontSize=(16+Math.random()*22)+'px';
      a.style.animationDuration=(3+Math.random()*3)+'s'; a.style.animationDelay=(i*0.09)+'s';
      document.body.appendChild(a); setTimeout(function(){a.remove()},7500);
    })(i)}
  }
  /* 3. Page inversion: the whole page flips like an inverted segment, then flips back */
  function flip(){
    if(!cyber())return; toast('> inversion called: breakpoints 5\u2032 and 3\u2032. Recombination suppressed.');
    if(reduce)return; root.classList.add('cy-flip'); setTimeout(function(){root.classList.remove('cy-flip')},2600);
  }
  /* typed words + Konami code */
  var buf='', seq=[], KON=[38,38,40,40,37,39,37,39,66,65];
  document.addEventListener('keydown',function(e){
    if(!cyber()||e.metaKey||e.ctrlKey||e.altKey)return;
    var t=e.target; if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable))return;
    seq.push(e.keyCode); seq=seq.slice(-10);
    if(seq.join()===KON.join()){seq=[];swarm();toast('> cheat accepted: +30 first-author papers (not really)');return}
    if(e.key&&e.key.length===1){
      buf=(buf+e.key.toLowerCase()).slice(-8);
      if(/flip$/.test(buf)){buf='';flip()}
      else if(/ant$/.test(buf)){buf='';swarm()}
      else if(/atcg$/.test(buf)){buf='';toast('> read mapped. MAPQ 60. Nice typing.')}
      else if(/cricket$/.test(buf)){buf='';toast('> ...          (flatwing males do not answer)')}
    }
  });
  /* 4. Tap the name in the nav five times (works on phones) */
  var taps=0,tapT=null;
  document.addEventListener('click',function(e){
    if(!cyber()||!e.target.closest)return;
    if(e.target.closest('.site-nav .who')){
      taps++; clearTimeout(tapT); tapT=setTimeout(function(){taps=0},1600);
      if(taps>=5){taps=0;swarm()}
    }
    if(e.target.closest('.cy-hud')){flip()}
  });
  /* 5. HUD: scroll position as a genome coordinate */
  function hud(){
    var el=document.querySelector('.cy-hud'); if(!el||!cyber())return;
    var max=Math.max(1,root.scrollHeight-innerHeight), f=Math.min(1,Math.max(0,scrollY/max));
    var bp=Math.round(f*13800000), strand=f>0.18&&f<0.34?'\u2212':'+';
    el.textContent='chr3:'+bp.toLocaleString('en-US')+' ('+strand+')  \u00b7  '+(strand==='+'?'collinear':'INVERTED');
    el.classList.toggle('inv',strand!=='+');
  }
  addEventListener('scroll',hud,{passive:true});
  /* 6. Tab title when you leave */
  var title=document.title;
  document.addEventListener('visibilitychange',function(){
    if(!cyber()){document.title=title;return}
    document.title=document.hidden?'\u26A0 signal lost \u00b7 crickets silent':title;
  });
  document.addEventListener('DOMContentLoaded',function(){greet();hud()});
  new MutationObserver(function(){greet();hud()}).observe(root,{attributes:true,attributeFilter:['data-skin']});
})();

/* Favourite track: the YouTube player is created only after a press on play. */
document.addEventListener('click',function(e){
  var b=e.target.closest?e.target.closest('.np-play'):null; if(!b)return;
  var box=b.parentNode, id=box.getAttribute('data-yt'), start=parseInt(box.getAttribute('data-start'),10)||0;
  if(!/^[\w-]{11}$/.test(id))return;
  var f=document.createElement('iframe');
  f.src='https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&start='+start+'&rel=0';
  f.title='Marshmello, Alone (official video)';
  f.allow='autoplay; encrypted-media; picture-in-picture'; f.allowFullscreen=true; f.referrerPolicy='strict-origin-when-cross-origin';
  box._orig=box.innerHTML; box.innerHTML=''; box.appendChild(f);
});
