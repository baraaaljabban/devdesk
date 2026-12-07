window.dragScrolled = false;

(() => {
  let sent = 0;
  const report = (kind, msg, src, line, col, stack) => {
    if (sent++ > 20) return;
    fetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-DevDesk': '1' },
      body: JSON.stringify({ kind, msg: String(msg).slice(0, 500), src, line, col, stack: String(stack || '').slice(0, 1500), ua: navigator.userAgent }),
    }).catch(() => {});
  };
  window.__report = report;
  window.addEventListener('error', (e) => report('error', e.message, e.filename, e.lineno, e.colno, e.error && e.error.stack));
  window.addEventListener('unhandledrejection', (e) => report('rejection', e.reason && (e.reason.message || e.reason), '', 0, 0, e.reason && e.reason.stack));
})();

window.addEventListener('click', (e) => {
  if (!window.dragScrolled) return;
  window.dragScrolled = false;
  e.stopPropagation();
  e.preventDefault();
}, true);

function smoothScroll(el) {
  if (!el || el.__smooth) return el && el.__smooth;
  let target = el.scrollTop;
  let anim = null;
  let lastWheel = { d: 0, t: -1000 };
  const max = () => Math.max(0, el.scrollHeight - el.clientHeight);

  const host = el.parentElement;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const strips = ['up', 'down'].map((dir) => {
    const s = document.createElement('div');
    s.className = `edge-strip ${dir}`;
    s.innerHTML = `<span>${dir === 'up' ? '▲' : '▼'}</span>`;
    s.hidden = true;
    host.appendChild(s);
    return s;
  });

  function placeStrips() {
    const H = 26;
    for (const s of strips) {
      s.style.left = `${el.offsetLeft}px`;
      s.style.width = `${el.clientWidth}px`;
      s.style.top = `${s.classList.contains('up') ? el.offsetTop : el.offsetTop + el.offsetHeight - H}px`;
      s.style.height = `${H}px`;
    }
  }

  let hoverDir = 0;
  let hoverStart = 0;
  let hoverLast = 0;
  let hoverAnim = null;
  function hoverStop() { clearInterval(hoverAnim); hoverAnim = null; }
  function hoverStep() {
    if (!hoverDir || el.offsetParent === null) { hoverStop(); return; }
    const now = performance.now();
    const dt = Math.min(64, now - hoverLast);
    hoverLast = now;
    const pxPerMs = Math.min(1.1, 0.16 + (now - hoverStart) / 900);
    el.scrollTop += hoverDir * pxPerMs * dt;
    target = el.scrollTop;
    edges();
    const m = max();
    if ((hoverDir < 0 && el.scrollTop <= 0) || (hoverDir > 0 && el.scrollTop >= m)) { hoverDir = 0; hoverStop(); }
  }
  strips.forEach((s, i) => {
    const dir = i === 0 ? -1 : 1;
    s.addEventListener('mouseenter', () => {
      stop();
      hoverDir = dir;
      hoverStart = hoverLast = performance.now();
      s.classList.add('active');
      if (!hoverAnim) hoverAnim = setInterval(hoverStep, 16);
    });
    s.addEventListener('mouseleave', () => { if (hoverDir === dir) hoverDir = 0; s.classList.remove('active'); });
    s.addEventListener('click', (e) => {
      e.stopPropagation();
      hoverDir = 0;
      scrollTo(el.scrollTop + dir * el.clientHeight * 0.85);
    });
  });

  function edges() {
    const m = max();
    const canUp = el.scrollTop > 4;
    const canDown = m > 0 && el.scrollTop < m - 4;
    el.classList.toggle('fade-top', canUp);
    el.classList.toggle('fade-bottom', canDown);
    const visible = el.offsetParent !== null;
    if (strips[0].hidden === (canUp && visible) || strips[1].hidden === (canDown && visible)) placeStrips();
    strips[0].hidden = !(canUp && visible);
    strips[1].hidden = !(canDown && visible);
    if (!canUp) strips[0].classList.remove('active');
    if (!canDown) strips[1].classList.remove('active');
    if (el.__onScroll) el.__onScroll(m - el.scrollTop);
  }

  const DURATION = 180;
  let from = 0;
  let startedAt = 0;
  let fallback = null;

  function step(now) {
    const p = Math.min(1, (now - startedAt) / DURATION);
    const eased = 1 - Math.pow(1 - p, 3);
    el.scrollTop = from + (target - from) * eased;
    edges();
    if (p < 1) anim = requestAnimationFrame(step);
    else { el.scrollTop = target; anim = null; edges(); }
  }

  function stop() {
    if (anim) cancelAnimationFrame(anim);
    anim = null;
    clearTimeout(fallback);
  }

  function scrollTo(y, smooth = true) {
    target = Math.max(0, Math.min(max(), y));
    stop();
    if (!smooth) { el.scrollTop = target; edges(); return; }
    from = el.scrollTop;
    startedAt = performance.now();
    anim = requestAnimationFrame(step);
    fallback = setTimeout(() => {
      if (anim && Math.abs(el.scrollTop - from) < 1 && Math.abs(target - from) >= 1) { stop(); el.scrollTop = target; edges(); }
    }, DURATION + 120);
  }

  el.addEventListener('wheel', (e) => {
    if (max() <= 0) return;
    e.preventDefault();
    const now = performance.now();
    if (e.deltaY === lastWheel.d && now - lastWheel.t < 5) return;
    lastWheel = { d: e.deltaY, t: now };
    const unit = e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? el.clientHeight : 1;
    const base = anim ? target : el.scrollTop;
    scrollTo(base + e.deltaY * unit);
  }, { passive: false });

  let down = false;
  let startY = 0;
  let startTop = 0;
  let lastY = 0;
  let lastT = 0;
  let velocity = 0;

  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('input, textarea, select')) return;
    down = true;
    window.dragScrolled = false;
    startY = lastY = e.clientY;
    startTop = el.scrollTop;
    lastT = performance.now();
    velocity = 0;
    stop();
  });

  window.addEventListener('mousemove', (e) => {
    if (!down) return;
    const dy = e.clientY - startY;
    if (!window.dragScrolled && Math.abs(dy) > 6) {
      window.dragScrolled = true;
      el.classList.add('dragging');
      try { window.getSelection().removeAllRanges(); } catch {}
    }
    if (!window.dragScrolled) return;
    el.scrollTop = startTop - dy;
    target = el.scrollTop;
    const t = performance.now();
    velocity = (lastY - e.clientY) / Math.max(1, t - lastT);
    lastY = e.clientY;
    lastT = t;
    edges();
  });

  window.addEventListener('mouseup', () => {
    if (!down) return;
    down = false;
    el.classList.remove('dragging');
    if (!window.dragScrolled) return;
    let v = velocity * 16;
    const glide = () => {
      v *= 0.92;
      el.scrollTop += v;
      target = el.scrollTop;
      edges();
      if (Math.abs(v) > 0.4 && el.scrollTop > 0 && el.scrollTop < max()) requestAnimationFrame(glide);
    };
    if (Math.abs(v) > 1) requestAnimationFrame(glide);
  });

  el.addEventListener('scroll', () => { if (!anim && !down) target = el.scrollTop; edges(); }, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(() => { placeStrips(); edges(); }).observe(el);
  new MutationObserver(edges).observe(el, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(edges).observe(el, { childList: true, subtree: true, characterData: true });
  edges();

  el.__smooth = {
    scrollTo,
    page: (dir) => scrollTo(el.scrollTop + dir * el.clientHeight * 0.85),
    refresh: () => { placeStrips(); edges(); },
    toBottom: (smooth = true) => scrollTo(max(), smooth),
    distanceFromBottom: () => max() - el.scrollTop,
  };
  return el.__smooth;
}
