(() => {
  const FADE_MS = 1200;
  const STAGE_S = 8;
  const vids = [$('vidA'), $('vidB')];
  const cap = $('wpCaption');
  const text = $('wpText');
  const ctrl = $('vidCtrl');
  const nextBtn = $('vidNext');
  const modeBtn = $('vidMode');

  let info = null;
  let active = -1;
  let cur = null;
  let staged = null;
  let crossfading = false;
  let jumpPending = false;
  let note = '';
  let noteTimer = null;
  let pollTimer = null;
  let playToken = 0;

  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-DevDesk': '1' }, body: JSON.stringify(body || {}) }).then((r) => r.json());
  const items = () => (info && info.playlist) || [];
  const rate = () => (info && info.speed) || 1;
  const indexOf = (item) => (item ? items().findIndex((v) => v.id === item.id) : -1);

  function nextAfter(item) {
    const list = items();
    const i = indexOf(item);
    for (let k = 1; k <= list.length; k++) {
      const v = list[(i + k) % list.length];
      if (v.ready) return v;
    }
    return null;
  }

  function playing() { return active >= 0 && vids[active].classList.contains('on'); }

  function flash(msg) {
    note = msg;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { note = ''; window.renderCaption(); }, 4000);
    window.renderCaption();
  }

  let photoTimer = null;
  function photoVisible(on) {
    clearTimeout(photoTimer);
    const layers = [...document.querySelectorAll('.wp')];
    if (on) layers.forEach((l) => { l.style.display = ''; });
    else photoTimer = setTimeout(() => layers.forEach((l) => { l.style.display = 'none'; }), FADE_MS + 100);
  }

  window.renderCaption = function renderCaption() {
    const photo = window.__photoCaption;
    if (playing() && cur) {
      const n = items().length;
      const i = indexOf(cur);
      const pos = n > 1 && i >= 0 ? ` <span class="dim">${i + 1}/${n}</span>` : '';
      const extra = note ? ` <span class="dim">· ${esc(note)}</span>` : '';
      text.innerHTML = `🎬 <b>${esc(cur.title)}</b> · ${esc(cur.credit)}${pos}${extra}`;
      text.title = cur.credit === 'Mixkit' ? `Mixkit Stock Video Free License${cur.quality ? ` · ${cur.quality === '2160' ? '4K' : `${cur.quality}p`}` : ''}` : '';
      if (cur.page) { text.dataset.open = JSON.stringify({ kind: 'url', url: cur.page }); text.dataset.label = 'video page'; } else delete text.dataset.open;
    } else if (photo) {
      text.innerHTML = photo.html;
      text.title = photo.title;
      if (photo.link) { text.dataset.open = JSON.stringify({ kind: 'url', url: photo.link }); text.dataset.label = 'about this picture'; } else delete text.dataset.open;
    } else {
      text.innerHTML = '';
      delete text.dataset.open;
    }
    const canVideo = info && info.available;
    ctrl.hidden = !canVideo;
    nextBtn.classList.toggle('ghost', !(canVideo && info.mode === 'video'));
    modeBtn.textContent = info && info.mode === 'video' ? '🖼' : '🎬';
    modeBtn.title = info && info.mode === 'video' ? 'Switch to photo' : 'Switch to video';
    nextBtn.title = 'Next clip';
    cap.hidden = false;
  };

  function fadeOutAll() {
    playToken++;
    photoVisible(true);
    vids.forEach((v) => v.classList.remove('on'));
    setTimeout(() => vids.forEach((v) => { if (!v.classList.contains('on')) v.pause(); }), FADE_MS + 50);
    active = -1;
    cur = null;
    staged = null;
    window.renderCaption();
  }

  function layerOver(incoming, outgoing) {
    incoming.classList.add('top');
    outgoing.classList.remove('top');
    incoming.classList.add('on');
    setTimeout(() => {
      if (!incoming.classList.contains('on') || !outgoing.classList.contains('on')) return;
      outgoing.style.transition = 'none';
      outgoing.classList.remove('on');
      void outgoing.offsetWidth;
      outgoing.style.transition = '';
      outgoing.pause();
    }, FADE_MS + 100);
  }

  function load(v, item) {
    if (v.dataset.id !== item.id) {
      v.dataset.id = item.id;
      v.src = item.src;
    }
    v.defaultPlaybackRate = rate();
    v.playbackRate = rate();
  }

  function play(item) {
    const token = ++playToken;
    const idx = active === 0 ? 1 : 0;
    const v = vids[idx];
    const other = vids[1 - idx];
    crossfading = true;
    load(v, item);
    if (v.currentTime > 0.05) { try { v.currentTime = 0; } catch {} }
    const go = () => {
      if (token !== playToken) return;
      v.playbackRate = rate();
      v.play().catch(() => {});
      layerOver(v, other);
      if (!other.classList.contains('on')) other.pause();
      active = idx;
      cur = item;
      staged = null;
      jumpPending = false;
      nextBtn.classList.remove('spin');
      photoVisible(false);
      window.renderCaption();
      setTimeout(() => { if (token === playToken) crossfading = false; }, FADE_MS + 150);
    };
    if (v.readyState >= 3) go();
    else v.addEventListener('canplay', go, { once: true });
    setTimeout(() => { if (token === playToken && active !== idx) crossfading = false; }, 15000);
  }

  function onTime(e) {
    const v = e.target;
    if (vids.indexOf(v) !== active || crossfading || !v.duration) return;
    const left = (v.duration - v.currentTime) / (v.playbackRate || 1);
    const other = vids[1 - active];
    if (!staged && left < STAGE_S && !other.classList.contains('on')) {
      staged = nextAfter(cur) || cur;
      load(other, staged);
      if (other.currentTime > 0.05) { try { other.currentTime = 0; } catch {} }
    }
    if (left <= FADE_MS / 1000 + 0.15 && v.duration > (FADE_MS / 1000) * 2) play(staged || nextAfter(cur) || cur);
  }

  vids.forEach((v) => {
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', (e) => { if (vids.indexOf(e.target) === active && !crossfading) play(staged || nextAfter(cur) || cur); });
    v.addEventListener('error', () => { if (window.__report) window.__report('video', `video error ${v.error && v.error.code}`, v.src, 0, 0, ''); });
  });

  function apply() {
    clearTimeout(pollTimer);
    if (!info || !info.available) { fadeOutAll(); return; }
    if (info.mode !== 'video' || (info.onBattery && !info.playOnBattery)) { fadeOutAll(); return; }
    const list = items();
    if (list.some((v) => !v.ready)) pollTimer = setTimeout(refresh, 8000);
    if (staged && indexOf(staged) < 0) staged = null;
    const first = list.find((v) => v.ready);
    if (!playing()) {
      if (first) play(first);
      window.renderCaption();
      return;
    }
    const same = list.find((v) => v.id === cur.id);
    if (same) cur = same;
    else if (jumpPending && first && !crossfading) play(first);
    window.renderCaption();
  }

  async function refresh() {
    try { info = await (await fetch('/api/video', { cache: 'no-store' })).json(); } catch { return; }
    apply();
  }

  nextBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (crossfading) return;
    const list = items();
    const later = list.slice(indexOf(cur) + 1);
    const nxt = later.find((v) => v.ready);
    if (nxt) { play(nxt); return; }
    if (later.length) { flash('next clip still downloading'); return; }
    nextBtn.classList.add('spin');
    try { info = { ...info, ...(await post('/api/video/next')) }; } catch { nextBtn.classList.remove('spin'); return; }
    jumpPending = true;
    if (!info.playlist.some((v) => v.ready)) flash('downloading new clips…');
    apply();
  });

  modeBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const mode = info && info.mode === 'video' ? 'photo' : 'video';
    try { await post('/api/video/mode', { mode }); } catch {}
    await refresh();
  });

  const offBtn = $('deskOff');
  let offArmed = null;
  offBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!offArmed) {
      offBtn.classList.add('armed');
      offBtn.textContent = '⏻ click again to restore Windows wallpaper';
      offArmed = setTimeout(() => { offArmed = null; offBtn.classList.remove('armed'); offBtn.textContent = '⏻'; }, 4000);
      return;
    }
    clearTimeout(offArmed);
    offBtn.textContent = '⏻ restoring…';
    try { await post('/api/desk/off'); } catch {}
  });

  refresh();
  setInterval(refresh, 10 * 60_000);
})();
