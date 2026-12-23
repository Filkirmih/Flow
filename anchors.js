(()=>{
const iconCache={};
function makeIconData(p){
  const c=document.createElement('canvas');c.width=c.height=64;
  const x=c.getContext('2d');
  x.fillStyle='#181a1f';
  x.beginPath();x.roundRect(0,0,64,64,16);x.fill();
  const g=x.createLinearGradient(8,56,56,8);
  g.addColorStop(0,p[0]);g.addColorStop(.55,p[1]);g.addColorStop(1,p[2]);
  x.strokeStyle=g;x.shadowColor=p[0];x.shadowBlur=6;
  [[23,2.6,.85],[17,3,1],[11.5,2.4,.8]].forEach(([r,w,a])=>{
    x.globalAlpha=a;x.lineWidth=w;x.beginPath();x.arc(32,32,r,0,Math.PI*2);x.stroke();
  });
  return c.toDataURL('image/png');
}
const PALETTES={
  work:['#6d5dfc','#a29bfe','#ffffff'],
  rest:['#2ecc71','#68b88e','#eafff3'],
  warn:['#e5c05b','#f39c12','#fff8e1'],
  crit:['#e06c75','#ff7675','#ffecee']
};
for(const k in PALETTES)iconCache[k]=makeIconData(PALETTES[k]);

let favLink=document.querySelector("link[rel*='icon']");
if(!favLink){favLink=document.createElement('link');favLink.rel='icon';document.head.appendChild(favLink)}
favLink.type='image/png';
favLink.href=iconCache.work;
let lastIconKey='work';
function setFavicon(mode){
  const k=iconCache[mode]?mode:'work';
  if(k!==lastIconKey){lastIconKey=k;favLink.href=iconCache[k]}
}

const st=document.createElement('style');
st.textContent=[
  '.anc-toast{position:fixed;top:18px;right:18px;z-index:99999;width:350px;max-width:calc(100vw - 36px);background:rgba(17,22,33,.95);backdrop-filter:blur(16px);border-radius:18px;padding:14px 16px;box-shadow:0 16px 40px rgba(0,0,0,.6);display:flex;flex-direction:column;gap:10px;transform:translateY(-20px);opacity:0;pointer-events:none;transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .25s}',
  '.anc-toast.show{transform:translateY(0);opacity:1;pointer-events:auto}',
  '.anc-toast.lvl-1{border:1px solid rgba(104,184,142,.72);box-shadow:0 16px 40px rgba(0,0,0,.6),0 0 24px rgba(104,184,142,.24)}',
  '.anc-toast.lvl-2{border:1px solid rgba(229,192,91,.78);box-shadow:0 16px 40px rgba(0,0,0,.6),0 0 26px rgba(229,192,91,.26)}',
  '.anc-toast.lvl-3{border:1px solid rgba(224,108,117,.82);box-shadow:0 16px 40px rgba(0,0,0,.6),0 0 28px rgba(224,108,117,.3)}',
  '.anc-top{display:flex;align-items:center;justify-content:space-between;gap:10px}',
  '.anc-badge{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:600;padding:3px 9px;border-radius:8px}',
  '.lvl-1 .anc-badge{background:rgba(104,184,142,.22);color:#8ce0b3}',
  '.lvl-2 .anc-badge{background:rgba(229,192,91,.22);color:#f3d27a}',
  '.lvl-3 .anc-badge{background:rgba(224,108,117,.24);color:#f28b93}',
  '.anc-close{background:transparent;border:none;color:var(--muted);font-size:15px;padding:4px 8px;border-radius:6px;cursor:pointer;position:relative;z-index:2}',
  '.anc-close *{pointer-events:none}',
  '.anc-close:hover{background:rgba(255,255,255,.08);color:var(--text)}',
  '.anc-title{font-size:14px;font-weight:600;color:var(--text);line-height:1.35;text-align:left}',
  '.anc-desc{font-size:12px;color:var(--muted);line-height:1.4;text-align:left}',
  '.anc-bar{display:flex;gap:8px;margin-top:2px}',
  '.anc-btn{flex:1;height:32px;border-radius:10px;font-size:12px;font-weight:600;cursor:pointer;border:1px solid transparent;position:relative;z-index:2}',
  '.anc-btn *{pointer-events:none}',
  '.lvl-1 .anc-btn.prim{background:rgba(104,184,142,.3);border-color:rgba(104,184,142,.65);color:#eaf8f0}',
  '.lvl-2 .anc-btn.prim{background:rgba(229,192,91,.3);border-color:rgba(229,192,91,.7);color:#fdf6df}',
  '.lvl-3 .anc-btn.prim{background:rgba(224,108,117,.32);border-color:rgba(224,108,117,.7);color:#fdebec}',
  '.anc-btn.sec{background:rgba(255,255,255,.06);border-color:var(--brd);color:var(--muted);font-weight:500}'
].join('');
document.head.appendChild(st);

const toast=document.createElement('div');
toast.className='anc-toast lvl-1';
document.body.appendChild(toast);

let toastTimer=0;
function hideToast(){clearTimeout(toastTimer);toast.classList.remove('show')}

function fmtStep(sec){
  const m=Math.floor(sec/60),s=sec%60;
  if(m===0)return s+' сек.';
  return s?`${m}:${String(s).padStart(2,'0')}`:`${m} мин.`;
}

function calcNextStep(baseSec,hitNum){
  const minFloor=baseSec>=2400?84:60;
  return Math.max(minFloor,Math.round(baseSec/Math.pow(2,hitNum)));
}

function sendDesktopNotification(hitCount,title,body){
  if(!('Notification'in window)||Notification.permission!=='granted')return;
  const icon=hitCount===1?iconCache.rest:hitCount===2?iconCache.warn:iconCache.crit;
  try{
    const n=new Notification(title,{body,icon,tag:'flow-anchor',renotify:true,requireInteraction:hitCount>=2});
    n.onclick=()=>{window.focus();n.close()};
  }catch(e){}
}

function showAnchorToast(hitCount,nextStepSec){
  const lvl=hitCount===1?1:hitCount===2?2:3;
  const titles={
    1:'Стоп-кран: время сделать перерыв',
    2:'Второе напоминание — пора отдохнуть',
    3:'Пора завершить подход и выдохнуть'
  };
  const bodyTxt='Следующее напоминание через '+fmtStep(nextStepSec)+', если продолжите работу.';

  toast.className='anc-toast lvl-'+lvl+' show';
  toast.innerHTML=[
    '<div class="anc-top"><span class="anc-badge">⚓ Сигнал #'+hitCount+'</span><button class="anc-close" id="ancCloseBtn" title="Закрыть">✕</button></div>',
    '<div class="anc-title">'+titles[lvl]+'</div>',
    '<div class="anc-desc">Вы в потоке. '+bodyTxt+'</div>',
    '<div class="anc-bar"><button class="anc-btn prim" id="ancRestBtn">☕ Начать отдых</button><button class="anc-btn sec" id="ancSkipBtn">Ещё поработаю</button></div>'
  ].join('');

  toast.querySelector('#ancCloseBtn').onclick=hideToast;
  toast.querySelector('#ancSkipBtn').onclick=hideToast;
  toast.querySelector('#ancRestBtn').onclick=()=>{
    hideToast();
    if(typeof window.finishToRest==='function')window.finishToRest();
  };

  sendDesktopNotification(hitCount,'⚓ '+titles[lvl],bodyTxt);

  clearTimeout(toastTimer);
  toastTimer=setTimeout(hideToast,20000);
}

let hitCount=0,nextTriggerSec=0,lastBaseSec=0,lastState='',lastTitle='',isStopping=false;

function readBaseStopKranSec(){
  try{if(typeof stopKranSec==='number'&&stopKranSec>0)return stopKranSec}catch(e){}
  const sel=document.querySelector('#stopKranSelect,select[id*="stop"],input[id*="stop"]');
  if(sel){const v=parseFloat(sel.value);if(v>0)return v>=60?v:v*60}
  return 2700;
}

function resetProgression(){
  hitCount=0;
  lastBaseSec=readBaseStopKranSec();
  nextTriggerSec=lastBaseSec;
}

const origSetOvertimeUI=window.setOvertimeUI;
window.setOvertimeUI=function(m,sec){
  if(typeof origSetOvertimeUI==='function')origSetOvertimeUI.apply(this,arguments);
  let curState='idle',curElapsed=0;
  try{
    if(typeof state!=='undefined')curState=state;
    if(typeof elapsedMs!=='undefined')curElapsed=elapsedMs;
  }catch(e){}
  if(isStopping||curState!=='work'||!m||m<=0||curElapsed<1000)return;
  if(hitCount===0){
    hitCount=1;
    const base=readBaseStopKranSec();
    const step=calcNextStep(base,1);
    const elSec=Math.floor(curElapsed/1000);
    nextTriggerSec=elSec+step;
    showAnchorToast(1,step);
  }
};

const origFinishToRest=window.finishToRest;
if(typeof origFinishToRest==='function'){
  window.finishToRest=function(){
    isStopping=true;
    resetProgression();
    hideToast();
    try{return origFinishToRest.apply(this,arguments)}finally{isStopping=false}
  };
}
const origStopAll=window.stopAll;
if(typeof origStopAll==='function'){
  window.stopAll=function(){
    isStopping=true;
    resetProgression();
    hideToast();
    try{return origStopAll.apply(this,arguments)}finally{isStopping=false}
  };
}

function fmtClock(ms){
  const total=Math.max(0,Math.floor(ms/1000));
  const h=Math.floor(total/3600),m=Math.floor((total%3600)/60),s=total%60;
  const mm=String(m).padStart(2,'0'),ss=String(s).padStart(2,'0');
  return h>0?`${h}:${mm}:${ss}`:`${mm}:${ss}`;
}

function updateTabAndProgression(){
  let curState='idle',curElapsed=0,curRest=0,curBase=readBaseStopKranSec();
  try{
    if(typeof state!=='undefined')curState=state;
    if(typeof elapsedMs!=='undefined')curElapsed=elapsedMs;
    if(typeof targetRestMs!=='undefined')curRest=targetRestMs;
  }catch(e){}

  if(curState!==lastState){
    if(curState==='idle'||curState==='rest'){resetProgression();hideToast()}
    else if(curState==='work'&&lastState==='idle'){resetProgression()}
    lastState=curState;
  }

  if(curBase!==lastBaseSec&&hitCount===0){
    lastBaseSec=curBase;
    nextTriggerSec=curBase;
  }

  if(curState==='work'&&curBase>0&&hitCount>=1){
    const elSec=Math.floor(curElapsed/1000);
    if(nextTriggerSec>0&&elSec>=nextTriggerSec){
      hitCount++;
      const step=calcNextStep(curBase,hitCount);
      nextTriggerSec=elSec+step;
      if(typeof window.playSignal==='function')window.playSignal();
      if(typeof window.triggerVibe==='function')window.triggerVibe([200,100,200]);
      showAnchorToast(hitCount,step);
    }
  }

  const titleText=curState==='rest'?fmtClock(curRest):fmtClock(curElapsed);
  if(titleText!==lastTitle){document.title=titleText;lastTitle=titleText}

  const iconMode=curState==='rest'?'rest':hitCount>=3?'crit':hitCount===2?'warn':'work';
  setFavicon(iconMode);
}

setInterval(updateTabAndProgression,1000);
updateTabAndProgression();
})();
(()=>{
const iconCache={};
function makeIconData(p){
  const c=document.createElement('canvas');c.width=c.height=64;
  const x=c.getContext('2d');
  x.fillStyle='#181a1f';
  x.beginPath();x.roundRect(0,0,64,64,16);x.fill();
  const g=x.createLinearGradient(8,56,56,8);
  g.addColorStop(0,p[0]);g.addColorStop(.55,p[1]);g.addColorStop(1,p[2]);
  x.strokeStyle=g;x.shadowColor=p[0];x.shadowBlur=6;
  [[23,2.6,.85],[17,3,1],[11.5,2.4,.8]].forEach(([r,w,a])=>{
    x.globalAlpha=a;x.lineWidth=w;x.beginPath();x.arc(32,32,r,0,Math.PI*2);x.stroke();
  });
  return c.toDataURL('image/png');
}
const PALETTES={
  work:['#6d5dfc','#a29bfe','#ffffff'],
  rest:['#2ecc71','#68b88e','#eafff3'],
  warn:['#e5c05b','#f39c12','#fff8e1'],
  crit:['#e06c75','#ff7675','#ffecee']
};
for(const k in PALETTES)iconCache[k]=makeIconData(PALETTES[k]);

let favLink=document.querySelector("link[rel*='icon']");
if(!favLink){favLink=document.createElement('link');favLink.rel='icon';document.head.appendChild(favLink)}
favLink.type='image/png';
favLink.href=iconCache.work;
let lastIconKey='work';
function setFavicon(mode){
  const k=iconCache[mode]?mode:'work';
  if(k!==lastIconKey){lastIconKey=k;favLink.href=iconCache[k]}
}

const st=document.createElement('style');
st.textContent=[
  '.anc-toast{position:fixed;top:18px;right:18px;z-index:99999;width:350px;max-width:calc(100vw - 36px);background:rgba(17,22,33,.95);backdrop-filter:blur(16px);border-radius:18px;padding:14px 16px;box-shadow:0 16px 40px rgba(0,0,0,.6);display:flex;flex-direction:column;gap:10px;transform:translateY(-20px);opacity:0;pointer-events:none;transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .25s}',
  '.anc-toast.show{transform:translateY(0);opacity:1;pointer-events:auto}',
  '.anc-toast.lvl-1{border:1px solid rgba(104,184,142,.72);box-shadow:0 16px 40px rgba(0,0,0,.6),0 0 24px rgba(104,184,142,.24)}',
  '.anc-toast.lvl-2{border:1px solid rgba(229,192,91,.78);box-shadow:0 16px 40px rgba(0,0,0,.6),0 0 26px rgba(229,192,91,.26)}',
  '.anc-toast.lvl-3{border:1px solid rgba(224,108,117,.82);box-shadow:0 16px 40px rgba(0,0,0,.6),0 0 28px rgba(224,108,117,.3)}',
  '.anc-top{display:flex;align-items:center;justify-content:space-between;gap:10px}',
  '.anc-badge{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:600;padding:3px 9px;border-radius:8px}',
  '.lvl-1 .anc-badge{background:rgba(104,184,142,.22);color:#8ce0b3}',
  '.lvl-2 .anc-badge{background:rgba(229,192,91,.22);color:#f3d27a}',
  '.lvl-3 .anc-badge{background:rgba(224,108,117,.24);color:#f28b93}',
  '.anc-close{background:transparent;border:none;color:var(--muted);font-size:15px;padding:4px 8px;border-radius:6px;cursor:pointer;position:relative;z-index:2}',
  '.anc-close *{pointer-events:none}',
  '.anc-close:hover{background:rgba(255,255,255,.08);color:var(--text)}',
  '.anc-title{font-size:14px;font-weight:600;color:var(--text);line-height:1.35;text-align:left}',
  '.anc-desc{font-size:12px;color:var(--muted);line-height:1.4;text-align:left}',
  '.anc-bar{display:flex;gap:8px;margin-top:2px}',
  '.anc-btn{flex:1;height:32px;border-radius:10px;font-size:12px;font-weight:600;cursor:pointer;border:1px solid transparent;position:relative;z-index:2}',
  '.anc-btn *{pointer-events:none}',
  '.lvl-1 .anc-btn.prim{background:rgba(104,184,142,.3);border-color:rgba(104,184,142,.65);color:#eaf8f0}',
  '.lvl-2 .anc-btn.prim{background:rgba(229,192,91,.3);border-color:rgba(229,192,91,.7);color:#fdf6df}',
  '.lvl-3 .anc-btn.prim{background:rgba(224,108,117,.32);border-color:rgba(224,108,117,.7);color:#fdebec}',
  '.anc-btn.sec{background:rgba(255,255,255,.06);border-color:var(--brd);color:var(--muted);font-weight:500}'
].join('');
document.head.appendChild(st);

const toast=document.createElement('div');
toast.className='anc-toast lvl-1';
document.body.appendChild(toast);

let toastTimer=0;
function hideToast(){clearTimeout(toastTimer);toast.classList.remove('show')}

function fmtStep(sec){
  const m=Math.floor(sec/60),s=sec%60;
  if(m===0)return s+' сек.';
  return s?`${m}:${String(s).padStart(2,'0')}`:`${m} мин.`;
}

function calcNextStep(baseSec,hitNum){
  const minFloor=baseSec>=2400?84:60;
  return Math.max(minFloor,Math.round(baseSec/Math.pow(2,hitNum)));
}

function sendDesktopNotification(hitCount,title,body){
  if(!('Notification'in window)||Notification.permission!=='granted')return;
  const icon=hitCount===1?iconCache.rest:hitCount===2?iconCache.warn:iconCache.crit;
  try{
    const n=new Notification(title,{body,icon,tag:'flow-anchor',renotify:true,requireInteraction:hitCount>=2});
    n.onclick=()=>{window.focus();n.close()};
  }catch(e){}
}

function showAnchorToast(hitCount,nextStepSec){
  const lvl=hitCount===1?1:hitCount===2?2:3;
  const titles={
    1:'Стоп-кран: время сделать перерыв',
    2:'Второе напоминание — пора отдохнуть',
    3:'Пора завершить подход и выдохнуть'
  };
  const bodyTxt='Следующее напоминание через '+fmtStep(nextStepSec)+', если продолжите работу.';

  toast.className='anc-toast lvl-'+lvl+' show';
  toast.innerHTML=[
    '<div class="anc-top"><span class="anc-badge">⚓ Сигнал #'+hitCount+'</span><button class="anc-close" id="ancCloseBtn" title="Закрыть">✕</button></div>',
    '<div class="anc-title">'+titles[lvl]+'</div>',
    '<div class="anc-desc">Вы в потоке. '+bodyTxt+'</div>',
    '<div class="anc-bar"><button class="anc-btn prim" id="ancRestBtn">☕ Начать отдых</button><button class="anc-btn sec" id="ancSkipBtn">Ещё поработаю</button></div>'
  ].join('');

  toast.querySelector('#ancCloseBtn').onclick=hideToast;
  toast.querySelector('#ancSkipBtn').onclick=hideToast;
  toast.querySelector('#ancRestBtn').onclick=()=>{
    hideToast();
    if(typeof window.finishToRest==='function')window.finishToRest();
  };

  sendDesktopNotification(hitCount,'⚓ '+titles[lvl],bodyTxt);

  clearTimeout(toastTimer);
  toastTimer=setTimeout(hideToast,20000);
}

let hitCount=0,nextTriggerSec=0,lastBaseSec=0,lastState='',lastTitle='',isStopping=false;

function readBaseStopKranSec(){
  try{if(typeof stopKranSec==='number'&&stopKranSec>0)return stopKranSec}catch(e){}
  const sel=document.querySelector('#stopKranSelect,select[id*="stop"],input[id*="stop"]');
  if(sel){const v=parseFloat(sel.value);if(v>0)return v>=60?v:v*60}
  return 2700;
}

function resetProgression(){
  hitCount=0;
  lastBaseSec=readBaseStopKranSec();
  nextTriggerSec=lastBaseSec;
}

const origSetOvertimeUI=window.setOvertimeUI;
window.setOvertimeUI=function(m,sec){
  if(typeof origSetOvertimeUI==='function')origSetOvertimeUI.apply(this,arguments);
  let curState='idle',curElapsed=0;
  try{
    if(typeof state!=='undefined')curState=state;
    if(typeof elapsedMs!=='undefined')curElapsed=elapsedMs;
  }catch(e){}
  if(isStopping||curState!=='work'||!m||m<=0||curElapsed<1000)return;
  if(hitCount===0){
    hitCount=1;
    const base=readBaseStopKranSec();
    const step=calcNextStep(base,1);
    const elSec=Math.floor(curElapsed/1000);
    nextTriggerSec=elSec+step;
    showAnchorToast(1,step);
  }
};

const origFinishToRest=window.finishToRest;
if(typeof origFinishToRest==='function'){
  window.finishToRest=function(){
    isStopping=true;
    resetProgression();
    hideToast();
    try{return origFinishToRest.apply(this,arguments)}finally{isStopping=false}
  };
}
const origStopAll=window.stopAll;
if(typeof origStopAll==='function'){
  window.stopAll=function(){
    isStopping=true;
    resetProgression();
    hideToast();
    try{return origStopAll.apply(this,arguments)}finally{isStopping=false}
  };
}

function fmtClock(ms){
  const total=Math.max(0,Math.floor(ms/1000));
  const h=Math.floor(total/3600),m=Math.floor((total%3600)/60),s=total%60;
  const mm=String(m).padStart(2,'0'),ss=String(s).padStart(2,'0');
  return h>0?`${h}:${mm}:${ss}`:`${mm}:${ss}`;
}

function updateTabAndProgression(){
  let curState='idle',curElapsed=0,curRest=0,curBase=readBaseStopKranSec();
  try{
    if(typeof state!=='undefined')curState=state;
    if(typeof elapsedMs!=='undefined')curElapsed=elapsedMs;
    if(typeof targetRestMs!=='undefined')curRest=targetRestMs;
  }catch(e){}

  if(curState!==lastState){
    if(curState==='idle'||curState==='rest'){resetProgression();hideToast()}
    else if(curState==='work'&&lastState==='idle'){resetProgression()}
    lastState=curState;
  }

  if(curBase!==lastBaseSec&&hitCount===0){
    lastBaseSec=curBase;
    nextTriggerSec=curBase;
  }

  if(curState==='work'&&curBase>0&&hitCount>=1){
    const elSec=Math.floor(curElapsed/1000);
    if(nextTriggerSec>0&&elSec>=nextTriggerSec){
      hitCount++;
      const step=calcNextStep(curBase,hitCount);
      nextTriggerSec=elSec+step;
      if(typeof window.playSignal==='function')window.playSignal();
      if(typeof window.triggerVibe==='function')window.triggerVibe([200,100,200]);
      showAnchorToast(hitCount,step);
    }
  }

  const titleText=curState==='rest'?fmtClock(curRest):fmtClock(curElapsed);
  if(titleText!==lastTitle){document.title=titleText;lastTitle=titleText}

  const iconMode=curState==='rest'?'rest':hitCount>=3?'crit':hitCount===2?'warn':'work';
  setFavicon(iconMode);
}

setInterval(updateTabAndProgression,1000);
updateTabAndProgression();
})();
