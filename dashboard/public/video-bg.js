(() => {
  const FADE_MS = 1200;
  const vids = [$('vidA'), $('vidB')];
  const cap = $('wpCaption');
  const text = $('wpText');
  const ctrl = $('vidCtrl');
  const nextBtn = $('vidNext');
  const modeBtn = $('vidMode');

  let info = null;
  let active = -1;
  let currentSrc = '';
  let crossfading = false;
  let pollTimer = null;

  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-DevDesk': '1' }, body: JSON.stringify(body || {}) }).then((r) => r.json());

  function playing() { return active >= 0 && vids[active].classList.contains('on'); }

  let photoTimer = null;
  function photoVisible(on) {
    clearTimeout(photoTimer);
    const layers = [...document.querySelectorAll('.wp')];
    if (on) layers.forEach((l) => { l.style.display = ''; });
    else photoTimer = setTimeout(() => layers.forEach((l) => { l.style.display = 'none'; }), FADE_MS + 100);
  }

  window.renderCaption = function renderCaption() {
    const photo = window.__photoCaption;
    const videoOn = playing() && info;
    if (videoOn) {
      text.innerHTML = `🎬 <b>${esc(info.title)}</b> · ${esc(info.credit)}`;
      text.title = info.credit === 'Mixkit' ? 'Mixkit Stock Video Free License' : '';
      if (info.page) { text.dataset.open = JSON.stringify({ kind: 'url', url: info.page }); text.dataset.label = 'video page'; } else delete text.dataset.open;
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
    nextBtn.hidden = !(canVideo && info.mode === 'video');
    modeBtn.textContent = info && info.mode === 'video' ? '🖼' : '🎬';
    modeBtn.title = info && info.mode === 'video' ? 'Switch to photo' : 'Switch to video';
    cap.hidden = false;
  };

  function fadeOutAll() {
    photoVisible(true);
    vids.forEach((v) => v.classList.remove('on'));
    setTimeout(() => vids.forEach((v) => { if (!v.classList.contains('on')) v.pause(); }), FADE_MS + 50);
    active = -1;
    currentSrc = '';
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

  function startOn(idx, src) {
    const v = vids[idx];
    const other = vids[1 - idx];
    v.src = src;
    v.currentTime = 0;
    const go = () => {
      v.play().catch(() => {});
      layerOver(v, other);
      if (!other.classList.contains('on')) other.pause();
      active = idx;
      currentSrc = src;
      photoVisible(false);
      window.renderCaption();
    };
    if (v.readyState >= 3) go();
    else v.addEventListener('canplay', go, { once: true });
  }

  function loopCrossfade(e) {
    const v = e.target;
    const idx = vids.indexOf(v);
    if (idx !== active || crossfading || !v.duration || v.duration < FADE_MS / 500) return;
    if (v.currentTime < v.duration - FADE_MS / 1000 - 0.15) return;
    crossfading = true;
    const other = vids[1 - idx];
    if (other.src !== v.src) other.src = v.src;
    other.currentTime = 0;
    other.play().catch(() => {});
    layerOver(other, v);
    active = 1 - idx;
    setTimeout(() => { crossfading = false; }, FADE_MS + 150);
  }
  vids.forEach((v) => {
    v.addEventListener('timeupdate', loopCrossfade);
    v.addEventListener('ended', (e) => { if (vids.indexOf(e.target) === active) { e.target.currentTime = 0; e.target.play().catch(() => {}); } });
    v.addEventListener('error', () => { if (window.__report) window.__report('video', `video error ${v.error && v.error.code}`, v.src, 0, 0, ''); });
  });

  function apply() {
    clearTimeout(pollTimer);
    if (!info || !info.available) { fadeOutAll(); return; }
    const blockedByBattery = info.onBattery && !info.playOnBattery;
    if (info.mode !== 'video' || blockedByBattery) { fadeOutAll(); return; }
    if (!info.ready) { window.renderCaption(); pollTimer = setTimeout(refresh, 8000); return; }
    const src = info.src;
    if (src !== currentSrc) startOn(active === 0 ? 1 : 0, src);
    else window.renderCaption();
  }

  async function refresh() {
    try { info = await (await fetch('/api/video', { cache: 'no-store' })).json(); } catch { return; }
    apply();
  }

  nextBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    nextBtn.classList.add('spin');
    try { info = { ...info, ...(await post('/api/video/next')) }; } catch {}
    nextBtn.classList.remove('spin');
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
