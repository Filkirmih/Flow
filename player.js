(() => {
  const FK = 'flow_fav_tracks_v1';
  const CK = 'flow_cur_track_v1';
  const DB = 'flow_music_db_v1';
  const ST = 'tracks';
  let favNames = [];
  let savedCur = '';
  try {
    const f = JSON.parse(localStorage.getItem(FK) || '[]');
    if (Array.isArray(f)) favNames = f;
    savedCur = localStorage.getItem(CK) || '';
  } catch (e) {}
  const saveFav = () => {
    try { localStorage.setItem(FK, JSON.stringify(favNames)); } catch (e) {}
  };
  const saveCur = n => {
    try { localStorage.setItem(CK, n || ''); } catch (e) {}
  };

  let dbP = null;
  function openDB() {
    if (dbP) return dbP;
    dbP = new Promise((res, rej) => {
      if (!window.indexedDB) return rej();
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(ST)) {
          r.result.createObjectStore(ST, { keyPath: 'name' });
        }
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => { dbP = null; rej(r.error); };
    });
    return dbP;
  }
  async function dbTx(mode, fn) {
    try {
      const db = await openDB();
      return await new Promise(res => {
        const tx = db.transaction(ST, mode);
        const out = fn(tx.objectStore(ST));
        tx.oncomplete = () => res(out?.result);
        tx.onerror = () => res(null);
      });
    } catch (e) {
      return null;
    }
  }
  const dbPut = items => dbTx('readwrite', st => items.forEach(it => st.put({ name: it.name, blob: it.blob })));
  const dbGet = name => dbTx('readonly', st => st.get(name)).then(r => r?.blob || null);
  const dbDel = name => dbTx('readwrite', st => st.delete(name));
  const dbClr = () => dbTx('readwrite', st => st.clear());
  const dbKeys = async () => (await dbTx('readonly', st => st.getAllKeys())) || [];

  const aud = new Audio();
  aud.dataset.flowMusic = '1';
  aud.preload = 'none';
  aud.volume = window.FlowMedia?.getVol() ?? 0.6;
  let tracks = [];
  let curIdx = -1;
  let blobUrl = '';
  let playing = false;
  let shuffle = false;
  let rep = 'all';
  let searchQ = '';
  let restoring = true;
  let tok = 0;
  let dndBound = false;

  const st = document.createElement('style');
  st.textContent = [
    '.mp-bar{display:flex;gap:6px;align-items:center;flex-shrink:0}',
    '.mp-btn{height:30px;padding:0 11px;font-size:11.5px;font-weight:500;border-radius:8px;background:rgba(104,184,142,.22);border:1px solid rgba(104,184,142,.55);color:#eaf8f0;display:flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap}',
    '.mp-btn.sec{background:rgba(91,155,213,.2);border-color:rgba(91,155,213,.5);color:#eef5fc}',
    '.mp-btn.clr{background:rgba(255,255,255,.05);border-color:var(--brd);color:var(--muted);padding:0 9px}',
    '.mp-hint{flex:1;height:30px;padding:0 9px;border-radius:8px;background:rgba(255,255,255,.03);border:1px dashed rgba(255,255,255,.12);font-size:11px;color:var(--muted);display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.mp-num{width:25px;height:25px;border-radius:7px;background:rgba(255,255,255,.06);color:var(--muted);font-size:11px;display:flex;align-items:center;justify-content:center;flex-shrink:0}',
    '.pc-item.active .mp-num{background:rgba(104,184,142,.25);color:var(--rest);font-weight:600}',
    '.mp-acts{display:flex;align-items:center;gap:2px;flex-shrink:0}',
    '.pc-fitem.off{opacity:.65}'
  ].join('');
  document.head.appendChild(st);

  const mkInp = dir => {
    const i = document.createElement('input');
    i.type = 'file';
    i.style.display = 'none';
    if (dir) {
      i.webkitdirectory = true;
      i.directory = true;
      i.multiple = true;
    } else {
      i.accept = 'audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac';
      i.multiple = true;
    }
    document.body.appendChild(i);
    return i;
  };
  const fileInp = mkInp(false);
  const dirInp = mkInp(true);

  const esc = s => String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const fmt = s => {
    if (!isFinite(s) || s < 0) return '00:00';
    const n = Math.floor(s);
    return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  };
  const clean = n => String(n || 'Трек').replace(/\.[^/.]+$/, '');
  const isFav = n => favNames.includes(n);
  const toggleFav = (n, e) => {
    if (e) e.stopPropagation();
    const i = favNames.indexOf(n);
    i >= 0 ? favNames.splice(i, 1) : favNames.unshift(n);
    saveFav();
    window.FlowMedia?.refresh();
  };
  const revUrl = () => {
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      blobUrl = '';
    }
  };

  async function prepSrc(i) {
    const tr = tracks[i];
    if (!tr) return '';
    const b = tr.file || (await dbGet(tr.name));
    if (!b) return '';
    revUrl();
    blobUrl = URL.createObjectURL(b);
    return blobUrl;
  }

  async function playTr(i) {
    if (i < 0 || i >= tracks.length) return;
    const id = ++tok;
    window.FlowMedia?.stopRadio();
    if (window.FlowMedia) window.FlowMedia.activeSource = 'music';
    aud.volume = window.FlowMedia?.getVol() ?? 0.6;
    curIdx = i;
    saveCur(tracks[i].name);
    playing = true;
    window.FlowMedia?.refresh();
    const u = await prepSrc(i);
    if (id !== tok) return;
    if (!u) {
      playing = false;
      window.FlowMedia?.refresh();
      return;
    }
    aud.src = u;
    aud.play().catch(() => {
      if (id === tok) {
        playing = false;
        window.FlowMedia?.refresh();
      }
    });
  }

  async function togglePlay() {
    if (!tracks.length) {
      fileInp.click();
      return;
    }
    if (curIdx < 0) {
      playTr(0);
      return;
    }
    if (playing) {
      aud.pause();
      playing = false;
      window.FlowMedia?.refresh();
    } else {
      if (!aud.src || aud.src === location.href) {
        playTr(curIdx);
        return;
      }
      window.FlowMedia?.stopRadio();
      if (window.FlowMedia) window.FlowMedia.activeSource = 'music';
      aud.volume = window.FlowMedia?.getVol() ?? 0.6;
      playing = true;
      aud.play().catch(() => {
        playing = false;
        window.FlowMedia?.refresh();
      });
      window.FlowMedia?.refresh();
    }
  }

  function nextTr(auto = false) {
    if (!tracks.length) return;
    if (auto && rep === 'one' && curIdx >= 0) {
      aud.currentTime = 0;
      aud.play().catch(() => {});
      return;
    }
    if (shuffle && tracks.length > 1) {
      let n = curIdx;
      while (n === curIdx) n = Math.floor(Math.random() * tracks.length);
      playTr(n);
      return;
    }
    playTr((curIdx + 1) % tracks.length);
  }

  function prevTr() {
    if (!tracks.length) return;
    if (aud.currentTime > 4) {
      aud.currentTime = 0;
      return;
    }
    playTr((curIdx - 1 + tracks.length) % tracks.length);
  }

  async function handleFiles(fl) {
    const arr = Array.from(fl || []).filter(f => f.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|flac|aac|opus|wma)$/i.test(f.name));
    if (!arr.length) return;
    const auto = tracks.length === 0;
    const first = tracks.length;
    const toStore = [];
    arr.sort((a, b) => a.name.localeCompare(b.name, 'ru')).forEach(f => {
      const name = clean(f.name);
      const ei = tracks.findIndex(t => t.name === name);
      ei >= 0 ? (tracks[ei].file = f) : tracks.push({ name, file: f });
      toStore.push({ name, blob: f });
    });
    await dbPut(toStore);
    if (auto && tracks.length > 0) playTr(Math.min(first, tracks.length - 1));
    else window.FlowMedia?.refresh();
  }
  fileInp.onchange = e => { handleFiles(e.target.files); fileInp.value = ''; };
  dirInp.onchange = e => { handleFiles(e.target.files); dirInp.value = ''; };

  async function readEntriesList(entries) {
    const files = [];
    const readEntry = async entry => {
      if (!entry) return;
      if (entry.isFile) {
        await new Promise(res => entry.file(f => { files.push(f); res(); }, () => res()));
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        let batch = [];
        do {
          batch = await new Promise(res => reader.readEntries(res, () => res([])));
          for (const child of batch) await readEntry(child);
        } while (batch.length > 0);
      }
    };
    for (const en of entries) await readEntry(en);
    return files;
  }

  aud.addEventListener('ended', () => nextTr(true));
  aud.addEventListener('loadedmetadata', () => {
    if (!playing && !document.hidden) window.FlowMedia?.refresh();
  });
  aud.addEventListener('timeupdate', () => {
    if (document.hidden) return;
    const du = aud.duration || 0;
    const cu = aud.currentTime || 0;
    const p = du > 0 ? Math.min(100, (cu / du) * 100) : 0;
    const bg = 'linear-gradient(to right,rgba(104,184,142,.85) 0%,rgba(104,184,142,.85) ' + p + '%,rgba(255,255,255,.35) ' + p + '%,rgba(255,255,255,.35) 100%)';
    const sk = document.querySelector('#mpSeek');
    const c = document.querySelector('#mpCur');
    const d = document.querySelector('#mpDur');
    if (c) c.textContent = fmt(cu);
    if (d && du > 0) d.textContent = fmt(du);
    if (sk && du > 0 && !sk.dataset.d) {
      sk.value = p;
      sk.style.setProperty('--track-bg', bg);
    }
  });

  const musicCtrl = {
    count: () => tracks.length,
    hasTracks: () => tracks.length > 0 && curIdx >= 0,
    isPlaying: () => playing,
    setVol: v => { aud.volume = v; },
    stop: () => { if (playing) { aud.pause(); playing = false; } },
    togglePlay,
    prev: prevTr,
    next: () => nextTr(false),
    toggleShuffle: () => { shuffle = !shuffle; window.FlowMedia?.refresh(); },
    toggleRepeat: () => { rep = rep === 'all' ? 'one' : 'all'; window.FlowMedia?.refresh(); },
    toggleCurrentFav: e => { if (curIdx >= 0 && tracks[curIdx]) toggleFav(tracks[curIdx].name, e); },
    seek: pct => { if (aud.duration > 0) aud.currentTime = (pct / 100) * aud.duration; },
    getState: () => {
      const tr = tracks[curIdx];
      const du = aud.duration || 0;
      const cu = aud.currentTime || 0;
      return tr ? {
        name: tr.name,
        playing,
        isFav: isFav(tr.name),
        shuffle,
        rep,
        curStr: fmt(cu),
        durStr: fmt(du),
        pct: du > 0 ? Math.min(100, (cu / du) * 100) : 0
      } : null;
    },
    renderFavTop: col => {
      if (!col) return;
      const pfl = col.querySelector('#favMusicList');
      const sfl = pfl ? pfl.scrollTop : 0;
      const fmHtml = !favNames.length
        ? '<div class="pc-fempty">Нажмите ☆ у трека</div>'
        : favNames.map((n, i) => {
            const li = tracks.findIndex(t => t.name === n);
            const act = li >= 0 && li === curIdx && playing;
            return '<div class="pc-fitem ' + (act ? 'active' : '') + ' ' + (li < 0 ? 'off' : '') + '" data-ftn="' + esc(n) + '" title="' + esc(n) + '"><span class="pc-fname">' + esc(n) + '</span><button type="button" class="pc-fdel" data-ftd="' + i + '">★</button></div>';
          }).join('');
      col.innerHTML = '<div class="pc-fhdr"><span>★ Любимая музыка</span><span>' + favNames.length + '</span></div><div class="pc-flist" id="favMusicList">' + fmHtml + '</div>';
      const nfl = col.querySelector('#favMusicList');
      if (nfl && sfl > 0) nfl.scrollTop = sfl;
      col.querySelectorAll('[data-ftn]').forEach(el => {
        const n = el.dataset.ftn;
        el.onclick = () => {
          const li = tracks.findIndex(t => t.name === n);
          li >= 0 ? playTr(li) : fileInp.click();
        };
        el.querySelector('[data-ftd]').onclick = e => toggleFav(n, e);
      });
    },
    renderPane: pane => {
      if (!pane) return;
      if (!dndBound) {
        dndBound = true;
        let dragDepth = 0;
        pane.addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; pane.classList.add('drag-over'); });
        pane.addEventListener('dragover', e => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
        pane.addEventListener('dragleave', () => { dragDepth--; if (dragDepth <= 0) { dragDepth = 0; pane.classList.remove('drag-over'); } });
        pane.addEventListener('drop', async e => {
          e.preventDefault();
          dragDepth = 0;
          pane.classList.remove('drag-over');
          const dt = e.dataTransfer;
          if (!dt) return;
          const rawFiles = Array.from(dt.files || []);
          const entries = Array.from(dt.items || []).map(it => it.webkitGetAsEntry?.()).filter(Boolean);
          if (entries.length) {
            const dropped = await readEntriesList(entries);
            if (dropped.length) { handleFiles(dropped); return; }
          }
          if (rawFiles.length) handleFiles(rawFiles);
        });
      }

      const pl = pane.querySelector('#mList');
      const sl = pl ? pl.scrollTop : 0;
      const inp = pane.querySelector('#mpSearch');
      const hf = document.activeElement === inp;
      const q = searchQ.toLowerCase().trim();
      const flt = tracks.map((t, i) => ({ t, i })).filter(x => !q || x.t.name.toLowerCase().includes(q));

      const lHtml = restoring
        ? '<div class="pc-empty">Загрузка списка треков...</div>'
        : !tracks.length
        ? '<div class="pc-empty">Перетащите сюда файлы или папку с музыкой<br>либо выберите кнопками выше</div>'
        : !flt.length
        ? '<div class="pc-empty">Ничего не найдено</div>'
        : flt.map(({ t, i }) => {
            const act = i === curIdx;
            const fv = isFav(t.name);
            return '<div class="pc-item ' + (act ? 'active' : '') + '" data-mi="' + i + '"><div class="mp-num">' + (act && playing ? '▶' : i + 1) + '</div><div class="pc-itxt"><div class="pc-iname">' + esc(t.name) + '</div><div class="pc-isub">' + (act ? (playing ? 'Воспроизводится' : 'На паузе') : 'Локальная библиотека') + '</div></div><div class="mp-acts"><button type="button" class="pc-star ' + (fv ? 'saved' : '') + '" data-mf="' + i + '">' + (fv ? '★' : '☆') + '</button><button type="button" class="pc-star" data-md="' + i + '">✕</button></div></div>';
          }).join('');

      const clrAllBtn = tracks.length ? '<button type="button" class="mp-btn clr" id="mpClr" title="Очистить всё">✕</button>' : '';
      const searchBar = '<div class="mp-bar"><input type="text" class="r-inp" id="mpSearch" placeholder="Поиск по музыке..." value="' + esc(searchQ) + '">' + (searchQ ? '<button type="button" class="mp-btn clr" id="mpSClr">✕</button>' : '') + '</div>';

      pane.innerHTML = '<div class="pc-phdr"><span>🎵 Моя музыка</span><span class="pc-pbadge">' + tracks.length + '</span></div><div class="pc-body"><div class="pc-top-slot"><div class="mp-bar"><button type="button" class="mp-btn" id="mpAddF">+ Файлы</button><button type="button" class="mp-btn sec" id="mpAddD">📁 Папка</button><div class="mp-hint">Можно перетащить мышью</div>' + clrAllBtn + '</div>' + searchBar + '</div><div class="pc-list" id="mList">' + lHtml + '</div></div>';

      pane.querySelector('#mpAddF').onclick = () => fileInp.click();
      pane.querySelector('#mpAddD').onclick = () => dirInp.click();
      const clr = pane.querySelector('#mpClr');
      if (clr) {
        clr.onclick = async () => {
          aud.pause();
          aud.removeAttribute('src');
          aud.load();
          revUrl();
          tracks = [];
          curIdx = -1;
          playing = false;
          searchQ = '';
          saveCur('');
          await dbClr();
          if (window.FlowMedia) window.FlowMedia.activeSource = 'radio';
          window.FlowMedia?.refresh();
        };
      }
      const sEl = pane.querySelector('#mpSearch');
      if (sEl) {
        sEl.oninput = e => {
          searchQ = e.target.value;
          musicCtrl.renderPane(pane);
        };
        if (hf) {
          sEl.focus();
          sEl.setSelectionRange(sEl.value.length, sEl.value.length);
        }
      }
      const scB = pane.querySelector('#mpSClr');
      if (scB) scB.onclick = () => { searchQ = ''; musicCtrl.renderPane(pane); };

      pane.querySelectorAll('[data-mi]').forEach(el => {
        const i = +el.dataset.mi;
        el.onclick = () => playTr(i);
        el.querySelector('[data-mf]').onclick = e => toggleFav(tracks[i].name, e);
        el.querySelector('[data-md]').onclick = async e => {
          e.stopPropagation();
          const dn = tracks[i].name;
          if (i === curIdx) {
            aud.pause();
            aud.removeAttribute('src');
            aud.load();
            revUrl();
            playing = false;
            curIdx = -1;
            saveCur('');
            if (window.FlowMedia) window.FlowMedia.activeSource = 'radio';
          } else if (i < curIdx) {
            curIdx--;
          }
          tracks.splice(i, 1);
          await dbDel(dn);
          window.FlowMedia?.refresh();
        };
      });

      const nl = pane.querySelector('#mList');
      if (nl && sl > 0) nl.scrollTop = sl;
    }
  };

  if (window.FlowMedia) {
    window.FlowMedia.musicCtrl = musicCtrl;
    aud.volume = window.FlowMedia.getVol();
  }

  (async () => {
    const wantMusic = localStorage.getItem('flow_media_playing') === 'music';
    const keys = await dbKeys();
    restoring = false;
    if (keys.length) {
      keys.map(String).sort((a, b) => a.localeCompare(b, 'ru')).forEach(name => tracks.push({ name, file: null }));
      if (tracks.length > 0) {
        const fi = savedCur ? tracks.findIndex(t => t.name === savedCur) : -1;
        curIdx = fi >= 0 ? fi : 0;
        if (window.FlowMedia && !window.FlowMedia.isAnyPlaying()) {
          window.FlowMedia.activeSource = 'music';
        }
        if (wantMusic) {
          try { localStorage.setItem('flow_media_playing', ''); } catch (e) {}
          playTr(curIdx);
          const resumeOnClick = () => {
            document.removeEventListener('pointerdown', resumeOnClick);
            if (!playing && curIdx >= 0) playTr(curIdx);
          };
          document.addEventListener('pointerdown', resumeOnClick, { once: true, passive: true });
        }
      }
    }
    window.FlowMedia?.refresh();
  })();
})();
