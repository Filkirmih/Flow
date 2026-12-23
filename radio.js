(() => {
  const RK = 'flow_radio_prefs_v1';
  const API = ['de1', 'fi1', 'nl1', 'at1'].map(
    s => `https://${s}.api.radio-browser.info/json/stations/search`
  );

  const COUNTRIES = [
    ['', 'Весь мир'],
    ['RU', 'Россия'],
    ['US', 'США'],
    ['GB', 'Великобритания'],
    ['DE', 'Германия'],
    ['FR', 'Франция'],
    ['JP', 'Япония'],
    ['BY', 'Беларусь'],
    ['KZ', 'Казахстан'],
    ['IT', 'Италия'],
    ['ES', 'Испания']
  ];

  const GENRES = [
    ['top', '🔥 Топ', []],
    ['lofi', 'Lo-Fi', ['lofi', 'chillhop']],
    ['ambient', 'Эмбиент', ['ambient', 'drone']],
    ['chillout', 'Чилаут', ['chillout', 'downtempo']],
    ['focus', 'Фокус', ['instrumental', 'study']],
    ['jazz', 'Джаз', ['jazz', 'smooth jazz']],
    ['classical', 'Классика', ['classical', 'piano']],
    ['lounge', 'Лаунж', ['lounge', 'bossa nova']],
    ['synthwave', 'Синтвейв', ['synthwave', 'retrowave']],
    ['retro', '80–90-е', ['80s', '90s']],
    ['rock', 'Рок', ['rock', 'classic rock']],
    ['indie', 'Инди', ['indie', 'indie rock']],
    ['electronic', 'Электроника', ['electronic', 'deep house']],
    ['pop', 'Поп', ['pop', 'hits']],
    ['hiphop', 'Хип-хоп', ['hiphop', 'rnb']],
    ['blues', 'Блюз', ['blues', 'soul']],
    ['folk', 'Фолк', ['folk', 'acoustic']],
    ['meditation', 'Релакс', ['meditation', 'sleep']],
    ['news', 'Новости', ['news', 'talk']]
  ];

  const DICT = {
    'лоуфай': ['lofi', 'chillhop'],
    'лофай': ['lofi', 'chillhop'],
    'эмбиент': ['ambient', 'chillout'],
    'чилаут': ['chillout', 'downtempo'],
    'спокойн': ['ambient', 'relax'],
    'для работы': ['lofi', 'instrumental'],
    'фокус': ['focus', 'instrumental'],
    'учеб': ['lofi', 'study'],
    'сон': ['sleep', 'ambient'],
    'джаз': ['jazz', 'smooth jazz'],
    'классик': ['classical', 'piano'],
    'пианин': ['piano', 'classical'],
    'ретро': ['80s', '90s', 'retro'],
    'синтвейв': ['synthwave', 'retrowave'],
    'рок': ['rock', 'indie'],
    'инди': ['indie', 'indie rock'],
    'поп': ['pop', 'hits'],
    'новост': ['news', 'talk'],
    'электрон': ['electronic', 'house'],
    'хаус': ['house', 'deep house'],
    'транс': ['trance'],
    'релакс': ['relax', 'chillout'],
    'лаунж': ['lounge', 'chillout'],
    'блюз': ['blues', 'soul'],
    'фолк': ['folk', 'acoustic'],
    'рэп': ['hiphop', 'rap'],
    'рекорд': ['record', 'рекорд'],
    'европа': ['europa plus', 'европа'],
    'маяк': ['маяк', 'mayak'],
    'вести': ['вести', 'vesti'],
    'энерджи': ['energy', 'nrj'],
    'дача': ['дача', 'dacha'],
    'наше': ['наше', 'nashe'],
    'максимум': ['maximum', 'максимум']
  };

  let prefs = { vol: 0.6, current: null, favorites: [], country: '' };
  try {
    const s = JSON.parse(localStorage.getItem(RK) || 'null');
    if (s) {
      if (typeof s.vol === 'number') prefs.vol = Math.max(0, Math.min(1, s.vol));
      if (s.current?.url) prefs.current = s.current;
      if (Array.isArray(s.favorites)) prefs.favorites = s.favorites;
      if (typeof s.country === 'string') prefs.country = s.country;
    }
  } catch (e) {}

  let saveT = 0;
  const save = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      try {
        localStorage.setItem(RK, JSON.stringify(prefs));
      } catch (e) {}
    }, 250);
  };

  const rAudio = new Audio();
  rAudio.preload = 'none';
  rAudio.volume = prefs.vol;

  let rPlaying = false;
  let rBuf = false;
  let genre = '';
  let results = [];
  let searching = false;
  let verifying = false;
  let err = '';
  let fastMirror = null;
  let runId = 0;
  let rShuffle = false;
  let isHidden = document.hidden;
  let cDropOpen = false;
  let addUrlOpen = false;
  let addUrlErr = '';

  const qCache = new Map();
  const hCache = new Map();

  function setHealthCache(u, status) {
    if (hCache.size >= 200 && !hCache.has(u)) {
      const oldest = hCache.keys().next().value;
      hCache.delete(oldest);
    }
    hCache.set(u, status);
  }

  function purgeDeadUrl(u) {
    if (!u) return;
    setHealthCache(u, false);
    results = results.filter(x => x.url !== u);
    for (const [k, list] of qCache.entries()) {
      qCache.set(k, list.filter(x => x.url !== u));
    }
  }

  let duckMult = 1;
  let duckRaf = 0;
  let duckTimer = 0;

  function applyEffVol() {
    const v = Math.max(0, Math.min(1, prefs.vol * duckMult));
    rAudio.volume = v;
    window.FlowMedia.musicCtrl?.setVol(v);
  }

  function animDuck(target, ms) {
    cancelAnimationFrame(duckRaf);
    clearTimeout(duckRaf);
    if (document.hidden) {
      duckMult = target;
      applyEffVol();
      return;
    }
    const s = duckMult;
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms);
      duckMult = s + (target - s) * (k * (2 - k));
      applyEffVol();
      if (k < 1) duckRaf = requestAnimationFrame(step);
    };
    duckRaf = requestAnimationFrame(step);
  }

  function triggerDuck(hold = 2200) {
    if (!window.FlowMedia.isAnyPlaying()) return;
    clearTimeout(duckTimer);
    animDuck(0.15, 220);
    duckTimer = setTimeout(() => animDuck(1, 500), hold);
  }

  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC?.prototype.createOscillator) {
      const o = AC.prototype.createOscillator;
      AC.prototype.createOscillator = function () {
        triggerDuck(2200);
        return o.apply(this, arguments);
      };
    }
    const op = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      if (this !== rAudio && !this.dataset?.flowMusic) triggerDuck(2200);
      return op.apply(this, arguments);
    };
  } catch (e) {}

  window.FlowMedia = {
    activeSource: 'radio',
    musicCtrl: null,
    getVol: () => prefs.vol * duckMult,
    setVol: v => {
      prefs.vol = Math.max(0, Math.min(1, v));
      applyEffVol();
      save();
      syncVolUI();
    },
    isAnyPlaying: () => rPlaying || (window.FlowMedia.musicCtrl?.isPlaying() || false),
    stopRadio: () => {
      if (rPlaying || rBuf) {
        rAudio.pause();
        rAudio.removeAttribute('src');
        rAudio.load();
        rPlaying = false;
        rBuf = false;
      }
    },
    stopMusic: () => window.FlowMedia.musicCtrl?.stop(),
    refresh: () => {
      if (!isHidden) renderAll();
    }
  };

  document.addEventListener('visibilitychange', () => {
    isHidden = document.hidden;
    document.body.classList.toggle('bg-sleep', isHidden);
    if (!isHidden) renderAll();
  });

  document.addEventListener('click', e => {
    if (cDropOpen && !e.target.closest('.r-cwrap')) {
      cDropOpen = false;
      const m = paneRadio.querySelector('.r-cmenu');
      if (m) m.remove();
    }
  });

  document.addEventListener('keydown', e => {
    const tag = document.activeElement?.tagName;
    if (
      tag === 'INPUT' ||
      tag === 'SELECT' ||
      tag === 'TEXTAREA' ||
      document.activeElement?.isContentEditable
    ) {
      return;
    }
    const mc = window.FlowMedia.musicCtrl;
    const isM = window.FlowMedia.activeSource === 'music' && mc?.hasTracks();
    if (e.code === 'Space') {
      e.preventDefault();
      isM ? mc.togglePlay() : toggleRadioPlay();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      isM ? mc.next() : stepRadio(1);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      isM ? mc.prev() : stepRadio(-1);
    }
  });

  const st = document.createElement('style');
  st.textContent = [
    'body{display:block!important;padding:12px!important;overflow:hidden!important}',
    'body.bg-sleep *{animation:none!important;transition:none!important}',
    'button{cursor:pointer!important;position:relative}',
    'button *{pointer-events:none!important}',
    '.pc-desk{display:grid;grid-template-columns:1fr 2fr;gap:12px;width:100%;height:calc(100vh - 24px);max-width:1840px;margin:0 auto}',
    '.pc-col-timer{min-width:0;min-height:0;height:100%;display:flex;border-radius:20px;overflow:hidden}',
    '.pc-col-timer .app{display:flex!important;flex-direction:column!important;justify-content:flex-start!important;width:100%!important;max-width:none!important;height:100%!important;max-height:100%!important;padding:14px!important;gap:8px!important;overflow:hidden!important;grid-template-areas:none!important;border-radius:20px!important;box-shadow:none!important;margin:0!important}',
    '.pc-col-timer .app::before,.pc-col-timer .app::after{display:none!important}',
    '.pc-col-timer .hero{padding:10px 0!important;flex-shrink:0!important}',
    '.pc-col-timer .time{font-size:clamp(46px,4.5vw,76px)!important}',
    '.pc-col-timer .controls,.pc-col-timer .settings-wrap{position:relative;z-index:5}',
    '.pc-col-timer .log-box{flex:1 1 auto!important;min-height:200px!important;max-height:none!important;display:flex!important;flex-direction:column!important;margin-bottom:0!important;overflow:hidden!important}',
    '.pc-col-timer .log-list{flex:1 1 auto!important;min-height:0!important;max-height:none!important;overflow-y:auto!important}',
    '.pc-col-timer .settings-wrap{margin-top:0!important;padding-top:8px!important;flex-shrink:0!important}',
    '.pc-right{display:grid;grid-template-rows:auto auto 1fr;gap:10px;min-width:0;min-height:0;height:100%}',
    '.pc-header{background:var(--card);backdrop-filter:blur(14px);border:1px solid var(--brd);border-radius:20px;overflow:hidden;padding:10px 16px;display:flex;align-items:center;gap:16px}',
    '.pch-id{display:flex;align-items:center;gap:11px;width:27%;min-width:190px;max-width:300px}',
    '.pch-cov{width:46px;height:46px;border-radius:13px;background:linear-gradient(135deg,rgba(91,155,213,.25),rgba(104,184,142,.22));border:1px solid rgba(255,255,255,.14);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;font-size:21px}',
    '.pch-cov.on{border-color:rgba(104,184,142,.65);box-shadow:0 0 18px rgba(104,184,142,.25)}',
    '.pch-cov img{width:100%;height:100%;object-fit:cover}',
    '.pch-info{flex:1;min-width:0;text-align:left}',
    '.pch-title{font-size:14px;line-height:1.35;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.pch-sub{font-size:11px;line-height:1.3;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}',
    '.pch-fav{width:34px;height:36px;padding:0;font-size:15px;border-radius:10px;background:rgba(255,255,255,.05);border:1px solid var(--brd);color:var(--muted);display:flex;align-items:center;justify-content:center;flex-shrink:0;z-index:2}',
    '.pch-fav.saved{color:#e5c05b;border-color:rgba(229,192,91,.45);background:rgba(229,192,91,.12)}',
    '.pch-mid{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}',
    '.pch-ctrl{display:flex;align-items:center;justify-content:center;gap:7px}',
    '.pch-btn{height:32px;padding:0 12px;font-size:12px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid var(--brd);color:var(--muted);display:flex;align-items:center;justify-content:center;z-index:2}',
    '.pch-btn.on{border-color:var(--rest);color:var(--text);background:rgba(104,184,142,.22)}',
    '.pch-btn.play{min-width:124px;background:linear-gradient(180deg,rgba(91,155,213,.34),rgba(91,155,213,.18));border-color:rgba(91,155,213,.6);color:#eef5fc;font-weight:600}',
    '.pch-btn.play.on{background:linear-gradient(180deg,rgba(104,184,142,.36),rgba(104,184,142,.18));border-color:rgba(104,184,142,.65);color:#eaf8f0}',
    '.pch-seek{display:flex;align-items:center;gap:9px;font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums;height:16px}',
    '.pch-seek input[type="range"]{flex:1;height:14px;cursor:pointer}',
    '.pch-eq{flex:1;height:16px;display:flex;align-items:center;justify-content:center;gap:3px;padding:0 6px}',
    '.pch-eq-b{flex:1;max-width:6px;height:4px;border-radius:3px;background:rgba(255,255,255,.16);transition:height .25s}',
    '.pch-eq.on .pch-eq-b{background:linear-gradient(180deg,var(--rest),var(--work));animation:eqB var(--d,.8s) infinite ease-in-out alternate;animation-delay:var(--dl,0s)}',
    '@keyframes eqB{0%{height:4px;opacity:.5}100%{height:15px;opacity:1}}',
    '.pch-vol{width:21%;min-width:155px;max-width:230px;display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--muted);background:rgba(10,14,22,.45);border:1px solid var(--brd);border-radius:12px;padding:8px 11px}',
    '.pch-vol input[type="range"]{flex:1;min-width:0;cursor:pointer}',
    '.pc-fav-top{height:142px;min-height:142px;max-height:142px;background:var(--card);backdrop-filter:blur(14px);border:1px solid var(--brd);border-radius:20px;overflow:hidden;padding:8px 12px;display:grid;grid-template-columns:1fr 1fr;gap:12px}',
    '.pc-fcol{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;background:rgba(10,14,22,.42);border:1px solid rgba(255,255,255,.05);border-radius:13px;padding:6px 8px}',
    '.pc-fhdr{font-size:11px;line-height:1.3;font-weight:600;color:var(--muted);display:flex;justify-content:space-between;padding-bottom:4px;margin-bottom:4px;border-bottom:1px solid rgba(255,255,255,.06);flex-shrink:0}',
    '.pc-flist{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:4px;padding-right:2px;-webkit-mask-image:linear-gradient(to bottom,#000 calc(100% - 14px),transparent 100%);mask-image:linear-gradient(to bottom,#000 calc(100% - 14px),transparent 100%);scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.16) transparent}',
    '.pc-flist::after{content:"";display:block;min-height:14px;flex-shrink:0}',
    '.pc-fitem{height:27px;min-height:27px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:5px;padding:0 8px;border-radius:7px;background:rgba(255,255,255,.035);border:1px solid transparent;font-size:11.5px;color:var(--text);cursor:pointer}',
    '.pc-fitem:hover{background:rgba(255,255,255,.065)}',
    '.pc-fitem.active{border-color:rgba(104,184,142,.55);background:rgba(104,184,142,.15)}',
    '.pc-fname{flex:1;min-width:0;line-height:1.35;padding:1px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left}',
    '.pc-fdel{padding:3px 6px;font-size:11px;border-radius:5px;background:transparent;border:none;color:#e5c05b;flex-shrink:0;z-index:2}',
    '.pc-fempty{height:100%;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--muted);opacity:.75}',
    '.pc-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px;min-height:0;overflow:hidden}',
    '.pc-pane{background:var(--card);backdrop-filter:blur(14px);border:1px solid var(--brd);border-radius:20px;overflow:hidden;padding:12px 12px 10px;display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0;position:relative}',
    '.pc-pane.drag-over{border-color:var(--rest);box-shadow:0 0 0 2px rgba(104,184,142,.35)}',
    '.pc-phdr{display:flex;align-items:center;justify-content:space-between;font-size:13px;line-height:1.3;font-weight:600;color:var(--text);padding:0 2px;flex-shrink:0}',
    '.pc-pbadge{font-size:11px;font-weight:500;color:var(--muted);background:rgba(255,255,255,.06);padding:2px 8px;border-radius:8px}',
    '.pc-body{flex:1;min-height:0;display:flex;flex-direction:column;gap:7px;overflow:hidden}',
    '.pc-top-slot{min-height:86px;display:flex;flex-direction:column;justify-content:space-between;gap:6px;flex-shrink:0;position:relative;z-index:4}',
    '.pc-list{flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:4px;padding:6px 4px 0 0;border-top:1px solid rgba(255,255,255,.06);-webkit-mask-image:linear-gradient(to bottom,#000 calc(100% - 22px),transparent 100%);mask-image:linear-gradient(to bottom,#000 calc(100% - 22px),transparent 100%);scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.18) transparent}',
    '.pc-list::after{content:"";display:block;min-height:24px;flex-shrink:0}',
    '.pc-list::-webkit-scrollbar,.pc-flist::-webkit-scrollbar,.log-list::-webkit-scrollbar,.app::-webkit-scrollbar,.r-cmenu::-webkit-scrollbar{width:4px}',
    '.pc-list::-webkit-scrollbar-thumb,.pc-flist::-webkit-scrollbar-thumb,.log-list::-webkit-scrollbar-thumb,.app::-webkit-scrollbar-thumb,.r-cmenu::-webkit-scrollbar-thumb{background:rgba(255,255,255,.18);border-radius:4px}',
    '.pc-item{height:42px;min-height:42px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 9px;border-radius:10px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.04);cursor:pointer}',
    '.pc-item:hover{background:rgba(255,255,255,.06)}',
    '.pc-item.active{border-color:rgba(104,184,142,.55);background:rgba(104,184,142,.15)}',
    '.r-thumb{width:26px;height:26px;border-radius:7px;background:rgba(255,255,255,.06);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;font-size:12px;position:relative}',
    '.r-thumb img{width:100%;height:100%;object-fit:cover}',
    '.r-ok{position:absolute;bottom:-1px;right:-1px;width:7px;height:7px;border-radius:50%;background:var(--rest);border:1px solid #0d1015}',
    '.pc-itxt{flex:1;min-width:0;text-align:left;display:flex;flex-direction:column;justify-content:center;gap:1px}',
    '.pc-iname{font-size:12px;line-height:1.35;font-weight:500;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.pc-isub{font-size:10px;line-height:1.3;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.pc-star{padding:6px 8px;font-size:14px;border-radius:7px;background:transparent;border:none;color:var(--muted);flex-shrink:0;z-index:2}',
    '.pc-star.saved{color:#e5c05b}',
    '.pc-empty{height:100%;min-height:60px;display:flex;align-items:center;justify-content:center;font-size:12px;line-height:1.4;color:var(--muted);text-align:center;padding:0 12px}',
    '.r-frow{display:flex;gap:5px;align-items:center;flex-shrink:0;position:relative;z-index:5}',
    '.r-cwrap{position:relative;flex-shrink:0}',
    '.r-cbtn{height:30px;background:rgba(0,0,0,.42);border:1px solid var(--brd);border-radius:8px;padding:0 9px;font-size:11.5px;color:var(--text);display:flex;align-items:center;gap:6px;white-space:nowrap;z-index:2}',
    '.r-cbtn:hover{border-color:rgba(255,255,255,.22)}',
    '.r-cmenu{position:absolute;top:34px;left:0;z-index:50;min-width:155px;max-height:240px;overflow-y:auto;background:#151a24;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:4px;box-shadow:0 10px 28px rgba(0,0,0,.6);display:flex;flex-direction:column;gap:2px}',
    '.r-copt{padding:5px 9px;border-radius:7px;font-size:11.5px;line-height:1.3;color:var(--text);text-align:left;background:transparent;border:none;width:100%}',
    '.r-copt:hover{background:rgba(255,255,255,.08)}',
    '.r-copt.active{background:rgba(91,155,213,.26);color:#eef5fc;font-weight:500}',
    '.r-inp{height:30px;flex:1;min-width:0;background:rgba(0,0,0,.35);border:1px solid var(--brd);border-radius:8px;padding:0 9px;font-size:12px;color:var(--text);outline:none;-webkit-user-select:text;user-select:text}',
    '.r-inp:focus{border-color:var(--work)}',
    '.r-sbtn{height:30px;padding:0 10px;font-size:11.5px;border-radius:8px;background:rgba(91,155,213,.22);border:1px solid rgba(91,155,213,.5);color:var(--text);flex-shrink:0;z-index:2}',
    '.r-ubtn{height:30px;padding:0 9px;font-size:11.5px;font-weight:500;border-radius:8px;background:rgba(104,184,142,.2);border:1px solid rgba(104,184,142,.5);color:#eaf8f0;flex-shrink:0;z-index:2}',
    '.r-ubtn.on{background:rgba(104,184,142,.35);border-color:var(--rest)}',
    '.r-ubox{background:rgba(10,14,22,.62);border:1px solid rgba(104,184,142,.4);border-radius:11px;padding:7px;display:flex;flex-direction:column;gap:5px;flex-shrink:0}',
    '.r-urow{display:flex;gap:5px;align-items:center}',
    '.r-uerr{font-size:11px;color:var(--w2);text-align:left;padding:0 2px}',
    '.r-genres{display:flex;flex-wrap:wrap;gap:4px;flex-shrink:0}',
    '.r-gchip{padding:4px 7px;font-size:10.5px;line-height:1.25;border-radius:7px;background:rgba(255,255,255,.04);border:1px solid var(--brd);color:var(--muted);white-space:nowrap;flex:1 0 auto;text-align:center;z-index:2}',
    '.r-gchip.active{border-color:var(--rest);color:var(--text);background:rgba(104,184,142,.22)}'
  ].join('');
  document.head.appendChild(st);

  const appCard = document.getElementById('appCard');
  const desk = document.createElement('div');
  const colTimer = document.createElement('div');
  const rightArea = document.createElement('div');
  const headerBox = document.createElement('div');
  const favTopBox = document.createElement('div');
  const favRadioCol = document.createElement('div');
  const favMusicCol = document.createElement('div');
  const colsArea = document.createElement('div');
  const paneRadio = document.createElement('div');
  const paneMusic = document.createElement('div');

  desk.className = 'pc-desk';
  colTimer.className = 'pc-col-timer';
  rightArea.className = 'pc-right';
  headerBox.className = 'pc-header';
  favTopBox.className = 'pc-fav-top';
  favRadioCol.className = 'pc-fcol';
  favMusicCol.className = 'pc-fcol';
  colsArea.className = 'pc-cols';
  paneRadio.className = 'pc-pane';
  paneMusic.className = 'pc-pane';

  colTimer.appendChild(appCard);
  favTopBox.append(favRadioCol, favMusicCol);
  colsArea.append(paneRadio, paneMusic);
  rightArea.append(headerBox, favTopBox, colsArea);
  desk.append(colTimer, rightArea);
  document.body.appendChild(desk);

  const esc = s =>
    String(s || '').replace(
      /[&<>"']/g,
      m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])
    );
  const safeImg = u =>
    typeof u === 'string' && u.trim().startsWith('https://') ? u.trim() : '';
  const isFav = u => prefs.favorites.some(s => s.url === u);

  const toggleFav = (s, e) => {
    if (e) e.stopPropagation();
    if (!s) return;
    const i = prefs.favorites.findIndex(x => x.url === s.url);
    i >= 0
      ? prefs.favorites.splice(i, 1)
      : prefs.favorites.unshift({
          name: s.name,
          url: s.url,
          tag: s.tag || '',
          cc: s.cc || '',
          logo: s.logo || ''
        });
    save();
    renderAll();
  };

  function addCustomStation(rawUrl, rawName) {
    const u = (rawUrl || '').trim();
    if (!/^https?:\/\/.+/i.test(u)) {
      addUrlErr = 'Введите ссылку, начинающуюся с http:// или https://';
      renderRadioPane(false);
      return;
    }
    let fallbackName = 'Моё радио';
    try {
      const host = new URL(u).hostname.replace(/^www\./, '');
      if (host) fallbackName = host;
    } catch (e) {}
    const name = (rawName || '').trim() || fallbackName;
    const stObj = { name, url: u, tag: 'Свой поток', cc: '', logo: '' };
    const exIdx = prefs.favorites.findIndex(x => x.url === u);
    if (exIdx >= 0) prefs.favorites.splice(exIdx, 1);
    prefs.favorites.unshift(stObj);
    save();
    addUrlOpen = false;
    addUrlErr = '';
    playSt(stObj);
  }

  function playSt(s) {
    if (!s?.url) return;
    window.FlowMedia.stopMusic();
    window.FlowMedia.activeSource = 'radio';
    err = '';
    prefs.current = s;
    save();
    rAudio.src = s.url;
    applyEffVol();
    rBuf = true;
    rPlaying = true;
    renderAll();
    rAudio.play().catch(() => {
      rPlaying = false;
      rBuf = false;
      purgeDeadUrl(s.url);
      err = 'Поток недоступен — удалён из списка';
      renderAll();
    });
  }

  function toggleRadioPlay() {
    if (!prefs.current) {
      prefs.favorites.length
        ? playSt(prefs.favorites[0])
        : results.length
        ? playSt(results[0])
        : loadGenre('top', true);
      return;
    }
    if (rPlaying || rBuf) {
      window.FlowMedia.stopRadio();
      renderAll();
    } else {
      playSt(prefs.current);
    }
  }

  function stepRadio(dir) {
    const pool = results.length ? results : prefs.favorites;
    if (!pool.length) return;
    if (rShuffle && pool.length > 1) {
      playSt(pool[Math.floor(Math.random() * pool.length)]);
      return;
    }
    const curIdx = prefs.current
      ? pool.findIndex(x => x.url === prefs.current.url)
      : -1;
    playSt(pool[(curIdx + dir + pool.length) % pool.length]);
  }

  rAudio.addEventListener('playing', () => {
    rBuf = false;
    rPlaying = true;
    err = '';
    if (prefs.current) setHealthCache(prefs.current.url, true);
    renderAll();
  });

  rAudio.addEventListener('waiting', () => {
    if (rPlaying) {
      rBuf = true;
      renderHeader();
    }
  });

  rAudio.addEventListener('error', () => {
    if (rPlaying) {
      rPlaying = false;
      rBuf = false;
      if (prefs.current) purgeDeadUrl(prefs.current.url);
      err = 'Поток недоступен — удалён из списка';
      renderAll();
    }
  });

  async function fetchFast(q) {
    const ms = fastMirror ? [fastMirror] : API;
    try {
      return await Promise.any(
        ms.map(async m => {
          const c = new AbortController();
          const t = setTimeout(() => c.abort(), 4500);
          try {
            const r = await fetch(m + q, { signal: c.signal });
            clearTimeout(t);
            if (!r.ok) throw 0;
            const j = await r.json();
            if (!Array.isArray(j)) throw 0;
            fastMirror = m;
            return j;
          } catch (e) {
            clearTimeout(t);
            throw e;
          }
        })
      );
    } catch (e) {
      if (fastMirror) {
        fastMirror = null;
        return fetchFast(q);
      }
      return null;
    }
  }

  function probe(u, ms = 4000) {
    if (hCache.has(u)) return Promise.resolve(hCache.get(u));
    return new Promise(res => {
      const a = new Audio();
      a.preload = 'metadata';
      a.muted = true;
      let done = false;
      const fin = status => {
        if (done) return;
        done = true;
        clearTimeout(t);
        a.onloadedmetadata = a.onloadeddata = a.oncanplay = a.onerror = null;
        try {
          a.pause();
          a.removeAttribute('src');
          a.load();
        } catch (e) {}
        setHealthCache(u, status);
        res(status);
      };
      const t = setTimeout(() => fin(false), ms);
      a.onloadedmetadata = a.onloadeddata = a.oncanplay = () => fin(true);
      a.onerror = () => fin(false);
      a.src = u;
    });
  }

  async function verifyBatch(list, id) {
    const target = list.slice(0, 8);
    if (!target.length) {
      verifying = false;
      renderHeader();
      return;
    }
    verifying = true;
    renderHeader();
    let i = 0;
    await Promise.all(
      Array.from({ length: Math.min(2, target.length) }, async () => {
        while (i < target.length) {
          if (id !== runId) return;
          const s = target[i++];
          const ok = await probe(s.url);
          if (id !== runId) return;
          if (!ok) {
            purgeDeadUrl(s.url);
            if (!results.length && !err) err = 'Рабочие потоки не найдены';
            renderRadioPane(false);
          } else {
            const dot = paneRadio.querySelector(
              '[data-ok="' + CSS.escape(s.url) + '"]'
            );
            if (dot) dot.style.opacity = '1';
          }
        }
      })
    );
    if (id === runId) {
      verifying = false;
      renderHeader();
    }
  }

  function expand(raw) {
    const c = raw.toLowerCase().trim();
    const t = new Set([c]);
    for (const [r, sy] of Object.entries(DICT)) {
      if (c.includes(r)) sy.forEach(x => t.add(x));
    }
    c.split(/[\s,.-]+/)
      .filter(w => w.length >= 3)
      .forEach(w => {
        t.add(w);
        for (const [r, sy] of Object.entries(DICT)) {
          if (w.includes(r)) sy.forEach(x => t.add(x));
        }
      });
    return [...t].slice(0, 3);
  }

  function norm(raw, lim = 24) {
    const seen = new Set();
    const out = [];
    const bad = /\.(m3u8?|pls|xspf|asx)(\?|$)/i;
    for (const s of raw) {
      const u = s.url_resolved || s.url;
      if (
        !u ||
        !u.startsWith('https://') ||
        bad.test(u) ||
        seen.has(u) ||
        hCache.get(u) === false
      ) {
        continue;
      }
      seen.add(u);
      out.push({
        name: (s.name || 'Без названия').trim(),
        url: u,
        tag: (s.tags || '').split(',')[0] || '',
        cc: s.countrycode || '',
        logo: safeImg(s.favicon)
      });
      if (out.length >= lim) break;
    }
    return out;
  }

  async function loadGenre(gid, rst = true) {
    const id = ++runId;
    genre = gid;
    err = '';
    const ck = 'g:' + prefs.country + ':' + gid;
    if (qCache.has(ck)) {
      searching = false;
      results = qCache.get(ck).filter(s => hCache.get(s.url) !== false);
      renderRadioPane(rst);
      verifyBatch([...results], id);
      return;
    }
    searching = true;
    renderRadioPane(rst);
    const cc = prefs.country ? '&countrycode=' + encodeURIComponent(prefs.country) : '';
    const base =
      '?limit=30&hidebroken=true&lastcheckok=1&is_https=true&order=clickcount&reverse=true' +
      cc;
    const goObj = GENRES.find(g => g[0] === gid);
    const reqs =
      !goObj || gid === 'top'
        ? [fetchFast(base)]
        : goObj[2].slice(0, 2).map(t => fetchFast(base + '&tag=' + encodeURIComponent(t)));
    const res = await Promise.all(reqs);
    if (id !== runId) return;
    searching = false;
    if (res.every(r => r === null)) {
      err = 'Нет связи с базой радио';
      results = [];
      renderRadioPane(rst);
      return;
    }
    results = norm(res.flat().filter(Boolean), 24);
    qCache.set(ck, [...results]);
    if (!results.length) err = 'Станции не найдены';
    renderRadioPane(rst);
    verifyBatch([...results], id);
  }

  async function searchSt(q) {
    const qt = (q || '').trim();
    if (!qt) {
      loadGenre('top', true);
      return;
    }
    const id = ++runId;
    genre = '';
    err = '';
    const ck = 'q:' + prefs.country + ':' + qt.toLowerCase();
    if (qCache.has(ck)) {
      searching = false;
      results = qCache.get(ck).filter(s => hCache.get(s.url) !== false);
      renderRadioPane(true);
      verifyBatch([...results], id);
      return;
    }
    searching = true;
    renderRadioPane(true);
    const cc = prefs.country ? '&countrycode=' + encodeURIComponent(prefs.country) : '';
    const base =
      '&limit=20&hidebroken=true&lastcheckok=1&is_https=true&order=clickcount&reverse=true' +
      cc;
    const ts = expand(qt);
    const reqs = [
      fetchFast('?name=' + encodeURIComponent(ts[0]) + base),
      fetchFast('?tag=' + encodeURIComponent(ts[0]) + base)
    ];
    if (ts[1]) reqs.push(fetchFast('?name=' + encodeURIComponent(ts[1]) + base));
    const res = await Promise.all(reqs);
    if (id !== runId) return;
    searching = false;
    if (res.every(r => r === null)) {
      err = 'Нет связи с базой радио';
      results = [];
      renderRadioPane(true);
      return;
    }
    results = norm(res.flat().filter(Boolean), 24);
    qCache.set(ck, [...results]);
    if (!results.length) err = 'Ничего не найдено';
    renderRadioPane(true);
    verifyBatch([...results], id);
  }

  function syncVolUI() {
    const p = Math.round(prefs.vol * 100);
    const bg =
      'linear-gradient(to right,rgba(91,155,213,.85) 0%,rgba(91,155,213,.85) ' +
      p +
      '%,rgba(255,255,255,.35) ' +
      p +
      '%,rgba(255,255,255,.35) 100%)';
    const s = headerBox.querySelector('#rVolSlider');
    const l = headerBox.querySelector('#rVolLabel');
    if (s) {
      s.value = p;
      s.style.setProperty('--track-bg', bg);
    }
    if (l) l.textContent = p + '%';
  }

  const EQ_HTML = Array.from(
    { length: 24 },
    (_, i) =>
      '<span class="pch-eq-b" style="--d:' +
      (0.55 + (i % 5) * 0.14).toFixed(2) +
      's;--dl:' +
      ((i * 0.08) % 0.8).toFixed(2) +
      's"></span>'
  ).join('');

  function renderHeader() {
    const mc = window.FlowMedia.musicCtrl;
    const isM = window.FlowMedia.activeSource === 'music' && mc?.hasTracks();
    const ms = isM ? mc.getState() : null;

    let hTitle = 'Музыка и Радио';
    let hSub = 'Выберите трек или радиостанцию';
    let hLogo = '';
    let hPlaying = false;
    let hFav = false;
    let hCanFav = false;
    let hShuf = false;
    let hRep = 'all';

    if (isM && ms) {
      hTitle = esc(ms.name);
      hPlaying = ms.playing;
      hSub = hPlaying
        ? '<span style="color:var(--rest)">Музыка · В эфире</span>'
        : 'Музыка · На паузе';
      hFav = ms.isFav;
      hCanFav = true;
      hShuf = ms.shuffle;
      hRep = ms.rep;
    } else {
      const cur = prefs.current;
      if (cur) {
        hTitle = esc(cur.name);
        hLogo = safeImg(cur.logo);
        hFav = isFav(cur.url);
        hCanFav = true;
      }
      hPlaying = rPlaying;
      hShuf = rShuffle;
      if (err) hSub = '<span style="color:var(--w2)">' + esc(err) + '</span>';
      else if (rBuf) hSub = 'Радио · Подключение...';
      else if (rPlaying)
        hSub = '<span style="color:var(--rest)">Радио · В эфире</span>';
      else if (verifying) hSub = 'Проверка потоков...';
      else if (cur) hSub = 'Радио · На паузе';
    }

    const seekHtml =
      isM && ms
        ? '<div class="pch-seek"><span id="mpCur">' +
          ms.curStr +
          '</span><input type="range" id="mpSeek" min="0" max="100" step=".2" value="' +
          ms.pct +
          '"><span id="mpDur">' +
          ms.durStr +
          '</span></div>'
        : '<div class="pch-seek"><span>LIVE</span><div class="pch-eq ' +
          (rPlaying ? 'on' : '') +
          '">' +
          EQ_HTML +
          '</div><span>RADIO</span></div>';

    const vp = Math.round(prefs.vol * 100);
    const logoHtml = hLogo
      ? '<img src="' +
        esc(hLogo) +
        '" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'block\'">'
      : '';
    const favBtnHtml = hCanFav
      ? '<button class="pch-fav ' +
        (hFav ? 'saved' : '') +
        '" id="uFavBtn">' +
        (hFav ? '★' : '☆') +
        '</button>'
      : '';

    headerBox.innerHTML =
      '<div class="pch-id"><div class="pch-cov ' +
      (hPlaying ? 'on' : '') +
      '">' +
      logoHtml +
      '<span style="display:' +
      (hLogo ? 'none' : 'block') +
      '">' +
      (isM ? '🎵' : '📻') +
      '</span></div><div class="pch-info"><div class="pch-title">' +
      hTitle +
      '</div><div class="pch-sub">' +
      hSub +
      '</div></div>' +
      favBtnHtml +
      '</div><div class="pch-mid"><div class="pch-ctrl"><button class="pch-btn ' +
      (hShuf ? 'on' : '') +
      '" id="uShufBtn" title="Перемешать">🔀</button><button class="pch-btn" id="uPrevBtn" title="Назад (←)">⏮</button><button class="pch-btn play ' +
      (hPlaying ? 'on' : '') +
      '" id="uPlayBtn" title="Пробел">' +
      (hPlaying ? '⏸ Пауза' : '▶ Играть') +
      '</button><button class="pch-btn" id="uNextBtn" title="Вперёд (→)">⏭</button><button class="pch-btn ' +
      (isM && hRep === 'one' ? 'on' : '') +
      '" id="uRepBtn" title="Повтор">' +
      (isM && hRep === 'one' ? '🔂' : '🔁') +
      '</button></div>' +
      seekHtml +
      '</div><div class="pch-vol"><span>🔊</span><input type="range" id="rVolSlider" min="0" max="100" value="' +
      vp +
      '"><span class="vol-val" id="rVolLabel">' +
      vp +
      '%</span></div>';

    headerBox.querySelector('#uPlayBtn').onclick = () =>
      isM ? mc.togglePlay() : toggleRadioPlay();
    headerBox.querySelector('#uPrevBtn').onclick = () =>
      isM ? mc.prev() : stepRadio(-1);
    headerBox.querySelector('#uNextBtn').onclick = () =>
      isM ? mc.next() : stepRadio(1);
    headerBox.querySelector('#uShufBtn').onclick = () => {
      if (isM) mc.toggleShuffle();
      else {
        rShuffle = !rShuffle;
        renderHeader();
      }
    };
    headerBox.querySelector('#uRepBtn').onclick = () => {
      if (isM) mc.toggleRepeat();
    };
    const uFav = headerBox.querySelector('#uFavBtn');
    if (uFav) {
      uFav.onclick = e => {
        if (isM) mc.toggleCurrentFav(e);
        else if (prefs.current) toggleFav(prefs.current, e);
      };
    }

    if (isM && ms) {
      const sk = headerBox.querySelector('#mpSeek');
      if (sk) {
        sk.style.setProperty(
          '--track-bg',
          'linear-gradient(to right,rgba(104,184,142,.85) 0%,rgba(104,184,142,.85) ' +
            ms.pct +
            '%,rgba(255,255,255,.35) ' +
            ms.pct +
            '%,rgba(255,255,255,.35) 100%)'
        );
        const clr = () => {
          delete sk.dataset.d;
        };
        sk.onpointerdown = () => {
          sk.dataset.d = '1';
        };
        sk.onpointerup = sk.onpointercancel = clr;
        sk.oninput = e => mc.seek(+e.target.value);
      }
    }
    headerBox.querySelector('#rVolSlider').oninput = e =>
      window.FlowMedia.setVol((+e.target.value || 0) / 100);
    syncVolUI();
  }

  function renderRadioFavTop() {
    const pfr = favRadioCol.querySelector('#favRadioList');
    const sfr = pfr ? pfr.scrollTop : 0;
    const isM =
      window.FlowMedia.activeSource === 'music' &&
      window.FlowMedia.musicCtrl?.hasTracks();

    const frHtml = !prefs.favorites.length
      ? '<div class="pc-fempty">Нажмите ☆ у станции или + URL</div>'
      : prefs.favorites
          .map(
            (s, i) =>
              '<div class="pc-fitem ' +
              (!isM && prefs.current?.url === s.url && rPlaying ? 'active' : '') +
              '" data-fi="' +
              i +
              '" title="' +
              esc(s.name) +
              '"><span class="pc-fname">' +
              esc(s.name) +
              '</span><button class="pc-fdel" data-fd="' +
              i +
              '">★</button></div>'
          )
          .join('');

    favRadioCol.innerHTML =
      '<div class="pc-fhdr"><span>★ Любимое радио</span><span>' +
      prefs.favorites.length +
      '</span></div><div class="pc-flist" id="favRadioList">' +
      frHtml +
      '</div>';

    const nfr = favRadioCol.querySelector('#favRadioList');
    if (nfr && sfr > 0) nfr.scrollTop = sfr;
    favRadioCol.querySelectorAll('[data-fi]').forEach(el => {
      const s = prefs.favorites[+el.dataset.fi];
      el.onclick = () => playSt(s);
      el.querySelector('[data-fd]').onclick = e => toggleFav(s, e);
    });
  }

  function renderRadioPane(rst = false) {
    const pl = paneRadio.querySelector('#rList');
    const sl = !rst && pl ? pl.scrollTop : 0;
    const inp = paneRadio.querySelector('#rSearchInput');
    const sq = inp ? inp.value : '';
    const hf = document.activeElement === inp;
    const unInp = paneRadio.querySelector('#rCustName');
    const uuInp = paneRadio.querySelector('#rCustUrl');
    const unVal = unInp ? unInp.value : '';
    const uuVal = uuInp ? uuInp.value : '';
    const isM =
      window.FlowMedia.activeSource === 'music' &&
      window.FlowMedia.musicCtrl?.hasTracks();
    const curCountryName = (
      COUNTRIES.find(x => x[0] === prefs.country) || COUNTRIES[0]
    )[1];

    const lHtml = searching
      ? '<div class="pc-empty">Быстрый поиск...</div>'
      : !results.length
      ? '<div class="pc-empty">Выберите жанр или введите запрос</div>'
      : results
          .map((s, i) => {
            const act = !isM && prefs.current?.url === s.url && rPlaying;
            const st = isFav(s.url);
            const ok = hCache.get(s.url) === true;
            const lg = safeImg(s.logo);
            const sub =
              [s.cc ? s.cc.toUpperCase() : '', s.tag].filter(Boolean).join(' · ') ||
              'Онлайн-поток';
            const imgHtml = lg
              ? '<img src="' +
                esc(lg) +
                '" loading="lazy" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'block\'">'
              : '';
            const icoDisp = lg ? 'none' : 'block';
            const dotOp = ok ? '1' : '.2';
            return (
              '<div class="pc-item ' +
              (act ? 'active' : '') +
              '" data-i="' +
              i +
              '">' +
              '<div class="r-thumb">' +
              imgHtml +
              '<span style="display:' +
              icoDisp +
              '">📻</span>' +
              '<span class="r-ok" data-ok="' +
              esc(s.url) +
              '" style="opacity:' +
              dotOp +
              '"></span></div>' +
              '<div class="pc-itxt"><div class="pc-iname">' +
              esc(s.name) +
              '</div><div class="pc-isub">' +
              esc(sub) +
              '</div></div>' +
              '<button class="pc-star ' +
              (st ? 'saved' : '') +
              '" data-st="' +
              i +
              '">' +
              (st ? '★' : '☆') +
              '</button></div>'
            );
          })
          .join('');

    const addBoxHtml = addUrlOpen
      ? '<div class="r-ubox"><div class="r-urow"><input type="text" class="r-inp" id="rCustName" placeholder="Название станции (необязательно)" value="' +
        esc(unVal) +
        '"></div><div class="r-urow"><input type="text" class="r-inp" id="rCustUrl" placeholder="https://... прямая ссылка на поток" value="' +
        esc(uuVal) +
        '"><button class="r-ubtn on" id="rCustSave" type="button">Добавить</button></div>' +
        (addUrlErr ? '<div class="r-uerr">' + esc(addUrlErr) + '</div>' : '') +
        '</div>'
      : '';

    const genresHtml = GENRES.map(
      ([id, l]) =>
        '<button class="r-gchip ' +
        (genre === id ? 'active' : '') +
        '" data-g="' +
        id +
        '">' +
        esc(l) +
        '</button>'
    ).join('');

    paneRadio.innerHTML =
      '<div class="pc-phdr"><span>📻 Онлайн-радио</span><span class="pc-pbadge">' +
      results.length +
      '</span></div><div class="pc-body"><div class="pc-top-slot"><div class="r-frow"><div class="r-cwrap"><button class="r-cbtn" id="rCountryBtn" type="button"><span>' +
      esc(curCountryName) +
      '</span><span>▾</span></button></div><input type="text" class="r-inp" id="rSearchInput" placeholder="Жанр или название..." value="' +
      esc(sq) +
      '"><button class="r-sbtn" id="rSearchBtn">Найти</button><button class="r-ubtn ' +
      (addUrlOpen ? 'on' : '') +
      '" id="rAddUrlBtn" type="button" title="Добавить свою ссылку на радио">+ URL</button></div>' +
      addBoxHtml +
      '<div class="r-genres">' +
      genresHtml +
      '</div></div><div class="pc-list" id="rList">' +
      lHtml +
      '</div></div>';

    const cWrap = paneRadio.querySelector('.r-cwrap');
    const cBtn = paneRadio.querySelector('#rCountryBtn');
    const si = paneRadio.querySelector('#rSearchInput');
    const sb = paneRadio.querySelector('#rSearchBtn');
    const ub = paneRadio.querySelector('#rAddUrlBtn');

    cBtn.onclick = e => {
      e.stopPropagation();
      const old = cWrap.querySelector('.r-cmenu');
      if (old) {
        old.remove();
        cDropOpen = false;
        return;
      }
      cDropOpen = true;
      const menu = document.createElement('div');
      menu.className = 'r-cmenu';
      menu.innerHTML = COUNTRIES.map(
        ([c, l]) =>
          '<button type="button" class="r-copt ' +
          (prefs.country === c ? 'active' : '') +
          '" data-cc="' +
          c +
          '">' +
          esc(l) +
          '</button>'
      ).join('');
      menu.querySelectorAll('.r-copt').forEach(opt => {
        opt.onclick = ev => {
          ev.stopPropagation();
          cDropOpen = false;
          prefs.country = opt.dataset.cc;
          save();
          si.value.trim() ? searchSt(si.value) : loadGenre(genre || 'top', true);
        };
      });
      cWrap.appendChild(menu);
    };

    ub.onclick = () => {
      addUrlOpen = !addUrlOpen;
      addUrlErr = '';
      renderRadioPane(false);
      if (addUrlOpen) paneRadio.querySelector('#rCustUrl')?.focus();
    };

    if (addUrlOpen) {
      const nIn = paneRadio.querySelector('#rCustName');
      const uIn = paneRadio.querySelector('#rCustUrl');
      const sB = paneRadio.querySelector('#rCustSave');
      const submitCustom = () => addCustomStation(uIn.value, nIn.value);
      sB.onclick = submitCustom;
      uIn.onkeydown = e => {
        if (e.key === 'Enter') submitCustom();
      };
      nIn.onkeydown = e => {
        if (e.key === 'Enter') uIn.focus();
      };
    }

    sb.onclick = () => searchSt(si.value);
    si.onkeydown = e => {
      if (e.key === 'Enter') searchSt(si.value);
    };
    if (hf) {
      si.focus();
      si.setSelectionRange(si.value.length, si.value.length);
    }

    paneRadio.querySelectorAll('.r-gchip').forEach(
      b =>
        (b.onclick = () => {
          si.value = '';
          loadGenre(b.dataset.g, true);
        })
    );

    paneRadio.querySelectorAll('.pc-item').forEach(el => {
      const s = results[+el.dataset.i];
      el.onclick = () => playSt(s);
      el.querySelector('[data-st]').onclick = e => toggleFav(s, e);
    });

    const nl = paneRadio.querySelector('#rList');
    if (nl && sl > 0) nl.scrollTop = sl;
  }

  function renderAll() {
    renderHeader();
    renderRadioFavTop();
    window.FlowMedia.musicCtrl?.renderFavTop(favMusicCol);
    window.FlowMedia.musicCtrl?.renderPane(paneMusic);
    renderRadioPane(false);
  }

  renderAll();
  setTimeout(() => loadGenre('top', true), 350);
})();
