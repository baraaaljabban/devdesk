const $ = (id) => document.getElementById(id);
let CONFIG = { nameAr: '', workdayHours: 8, longDayHours: 9 };

const PALETTES = [
  { from: 0, a: '#1d1660', b: '#0b2a5c', c: '#3a1458', dots: ['#b794f6', '#6cb6ff', '#e6e6ff'], night: 1 },
  { from: 5, a: '#7a2e6e', b: '#c2593f', c: '#3b2a8f', dots: ['#ffb38a', '#ff8fa0', '#d2b8ff'], night: 0.5 },
  { from: 8, a: '#1f4fa8', b: '#0f8c8c', c: '#5b3fbf', dots: ['#8fe4f2', '#9cceff', '#d2b8ff'], night: 0 },
  { from: 16, a: '#a8562a', b: '#6b2f8f', c: '#c28a2a', dots: ['#ffd166', '#ffa45b', '#d2b8ff'], night: 0.2 },
  { from: 18, a: '#5a2a8f', b: '#a83a5a', c: '#1f2f7a', dots: ['#ff8fa0', '#b794f6', '#9cceff'], night: 0.7 },
  { from: 20, a: '#1d1660', b: '#0b2a5c', c: '#3a1458', dots: ['#b794f6', '#6cb6ff', '#e6e6ff'], night: 1 },
];

function greetings() {
  const ya = CONFIG.nameAr ? ` يا ${CONFIG.nameAr}` : '';
  return [
    { from: 0, text: `سهران${ya}؟ 🦉 لا تنسى تنام` },
    { from: 5, text: `صباح الخير${ya} ☕ يلا نبلّش` },
    { from: 12, text: `أهلين${ya} 🚀 شو في عنا اليوم؟` },
    { from: 17, text: `مسا الخير${ya} 🌙 آخر sprint للنهار` },
    { from: 22, text: `سهران${ya}؟ 🦉 لا تنسى تنام` },
  ];
}

function pick(list, hour) {
  let out = list[0];
  for (const x of list) if (hour >= x.from) out = x;
  return out;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function attr(obj) {
  return esc(JSON.stringify(obj));
}

function showToast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => t.classList.remove('show'), 1600);
}

async function openAction(action, label) {
  try {
    const r = await fetch('/api/open', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-DevDesk': '1' }, body: JSON.stringify(action) });
    showToast(r.ok ? `↗ ${label || 'opening'}` : 'could not open that');
  } catch {
    showToast('dashboard server is offline');
  }
}

let dragScrolled = false;
function enableDragScroll(el) {
  let startY = 0, startTop = 0, down = false;
  el.addEventListener('mousedown', (e) => { down = true; dragScrolled = false; startY = e.clientY; startTop = el.scrollTop; });
  window.addEventListener('mousemove', (e) => {
    if (!down) return;
    const dy = e.clientY - startY;
    if (Math.abs(dy) > 5) dragScrolled = true;
    if (dragScrolled) el.scrollTop = startTop - dy;
  });
  window.addEventListener('mouseup', () => { down = false; });
}

document.addEventListener('click', (e) => {
  if (dragScrolled) { dragScrolled = false; e.stopPropagation(); return; }
  const el = e.target.closest('[data-open]');
  if (!el) return;
  e.stopPropagation();
  const label = el.dataset.label || el.querySelector('.t, .tl, b, h2')?.textContent?.trim();
  openAction(JSON.parse(el.dataset.open), label);
});

let lastHour = -1;
function applyTimeOfDay(now) {
  const h = now.getHours();
  if (h === lastHour) return;
  lastHour = h;
  const p = pick(PALETTES, h);
  const root = document.documentElement.style;
  root.setProperty('--a', p.a);
  root.setProperty('--b', p.b);
  root.setProperty('--c', p.c);
  $('greetAr').textContent = pick(greetings(), h).text;
}

const fmtEn = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtAr = new Intl.DateTimeFormat('ar', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtHijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' });

function tick() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const h12 = now.getHours() % 12 || 12;
  $('hh').textContent = h12;
  $('mm').textContent = pad(now.getMinutes());
  $('ss').textContent = pad(now.getSeconds());
  $('ampm').textContent = now.getHours() < 12 ? 'AM' : 'PM';
  if (now.getSeconds() === 0 || !$('dateEn').textContent) {
    $('dateEn').textContent = fmtEn.format(now);
    $('dateAr').textContent = fmtAr.format(now);
    $('dateHijri').textContent = fmtHijri.format(now);
  }
  renderWorktime();
  applyTimeOfDay(now);
}

let work = null;
function hm(ms) {
  const m = Math.floor(ms / 60000);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

function renderWorktime() {
  if (!work) { $('dayLabel').textContent = 'tracking work hours…'; return; }
  const WORKDAY_MS = CONFIG.workdayHours * 3600_000;
  const LONG_MS = CONFIG.longDayHours * 3600_000;
  const pct = Math.min(1, work.today / WORKDAY_MS);
  $('dayFill').style.width = `${pct * 100}%`;
  $('dayFill').classList.toggle('over', work.today > LONG_MS);
  const tail = work.today >= LONG_MS ? ' · خلص بقى 🌿' : work.today >= WORKDAY_MS ? ` · ${CONFIG.workdayHours}h done ✅` : ` · ${hm(WORKDAY_MS - work.today)} to ${CONFIG.workdayHours}h`;
  $('dayLabel').textContent = `⏱ worked ${hm(work.today)} today${tail} · ${hm(work.week)} this week`;
}

function gb(n) {
  const v = n / 1024 ** 3;
  return v >= 100 ? `${v.toFixed(0)} GB` : `${v.toFixed(1)} GB`;
}

function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

function renderList(el, items, render, empty) {
  el.innerHTML = items.length ? items.map(render).join('') : `<li class="empty">${empty}</li>`;
}

function setRing(el, pct, color) {
  el.style.strokeDashoffset = String(314.16 * (1 - Math.max(0, Math.min(100, pct)) / 100));
  el.style.stroke = color;
  el.style.color = color;
}

function tempClass(t) {
  return t >= 85 ? 'hot-temp' : t >= 70 ? 'warm-temp' : '';
}

function renderPrs(gh) {
  const item = (kind) => (p) => `<li class="clickable" data-open="${attr({ kind: 'url', url: p.url })}" data-label="${esc(p.repo.split('/').pop())}#${p.number}">
      <span class="pr-dot ${kind === 'review' ? 'review' : p.draft ? 'draft' : ''}"></span>
      <span class="pr-text"><span class="t">${esc(p.title)}</span><span class="sub">${esc(p.repo.split('/').pop())}#${p.number}${p.draft ? ' · draft' : ''}</span></span>
      <span class="meta">${ago(p.updatedAt)}</span></li>`;
  if (!gh.available) {
    $('reviewList').innerHTML = '<li class="empty">gh not available — run gh auth login</li>';
    $('mineList').innerHTML = '';
    return;
  }
  const key = JSON.stringify([gh.review, gh.mine]);
  if (key === renderPrs.last) return;
  renderPrs.last = key;
  renderList($('reviewList'), gh.review, item('review'), 'Inbox zero. Nobody needs you. Enjoy it ✨');
  renderList($('mineList'), gh.mine, item('mine'), 'No open PRs — ship something?');
  $('reviewCount').textContent = gh.review.length;
  $('reviewCount').classList.toggle('hot', gh.review.length > 0);
  $('mineCount').textContent = gh.mine.length;
  $('prBtnSub').textContent = gh.review.length ? `${gh.review.length} waiting for your review` : 'nothing waiting — open GitHub';
}

function loadColor(pct) {
  return pct > 85 ? 'var(--red)' : pct > 60 ? 'var(--yellow)' : 'var(--green)';
}

function renderChipCard(prefix, d) {
  const dash = (v, f) => (v == null ? '–' : f(v));
  $(`${prefix}Load`).textContent = dash(d.load, (v) => `${Math.round(v)}%`);
  setRing($(`${prefix}Arc`), d.load || 0, loadColor(d.load || 0));
  $(`${prefix}Temp`).textContent = dash(d.temp, (v) => `${Math.round(v)}°`);
  $(`${prefix}Temp`).className = d.temp != null ? tempClass(d.temp) : '';
  $(`${prefix}Clock`).textContent = dash(d.ghz, (v) => `${v.toFixed(1)}G`);
  $(`${prefix}Power`).textContent = dash(d.power, (v) => `${Math.round(v)}W`);
  $(`${prefix}Name`).textContent = d.name || '';
  $(`${prefix}MemTxt`).textContent = d.memText || '–';
  $(`${prefix}MemFill`).style.width = `${d.memPct || 0}%`;
  const hist = d.history && d.history.length ? d.history : [0];
  const step = 300 / Math.max(1, hist.length - 1);
  $(`${prefix}Spark`).setAttribute('d', hist.map((v, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(48 - v * 0.46).toFixed(1)}`).join(' '));
}

function renderCpu(s, hw) {
  const cpu = hw.cpu || {};
  renderChipCard('cpu', {
    load: s.cpu,
    temp: cpu.temp,
    ghz: cpu.ghz,
    power: cpu.power,
    name: (hw.info.cpu || s.cpuModel || '').replace(/AMD |Intel\(R\) |Core\(TM\) |with Radeon Graphics|Processor/g, '').trim(),
    memText: `${gb(s.mem.used)} / ${gb(s.mem.total)}`,
    memPct: (100 * s.mem.used) / s.mem.total,
    history: s.cpuHistory,
  });
}

const gpuHistory = [];
function renderGpu(g) {
  if (!g.available) {
    renderChipCard('gpu', { name: g.sleeping ? 'sleeping on battery 🔋' : 'unavailable' });
    return;
  }
  gpuHistory.push(g.util || 0);
  if (gpuHistory.length > 60) gpuHistory.shift();
  renderChipCard('gpu', {
    load: g.util,
    temp: g.temp,
    ghz: g.clock ? g.clock / 1000 : null,
    power: g.power,
    name: g.name.replace(/NVIDIA GeForce |Laptop GPU/g, '').trim(),
    memText: `${(g.memUsed / 1024).toFixed(1)} / ${(g.memTotal / 1024).toFixed(0)} GB`,
    memPct: (100 * g.memUsed) / g.memTotal,
    history: gpuHistory,
  });
}

let wallpaperVersion = null;
let wpFront = 'wpA';
async function refreshWallpaper() {
  try {
    const w = await (await fetch('/api/wallpaper', { cache: 'no-store' })).json();
    if (!w.available || w.version === wallpaperVersion) return;
    wallpaperVersion = w.version;
    const img = new Image();
    img.onload = () => {
      const back = wpFront === 'wpA' ? 'wpB' : 'wpA';
      $(back).style.backgroundImage = `url("${img.src}")`;
      $(back).classList.add('on');
      $(wpFront).classList.remove('on');
      wpFront = back;
    };
    img.src = `/api/wallpaper/image?v=${encodeURIComponent(w.version)}`;
    const cap = $('wpCaption');
    if (w.meta && (w.meta.title || w.meta.place)) {
      cap.innerHTML = `📷 <b>${esc(w.meta.title)}</b>${w.meta.place ? ` · ${esc(w.meta.place)}` : ''}`;
      cap.title = w.meta.copyright || '';
      if (w.meta.link) { cap.dataset.open = JSON.stringify({ kind: 'url', url: w.meta.link }); cap.dataset.label = 'about this picture'; }
      else delete cap.dataset.open;
      cap.hidden = false;
    } else {
      cap.hidden = true;
    }
  } catch {}
}

function renderChips(s, hw) {
  const info = hw.info || {};
  const up = s.uptime;
  const chips = [];
  if (info.os) chips.push(`🪟 <b>${esc(info.os.replace('Microsoft ', ''))}</b> · ${esc(info.build)}`);
  if (info.cores) chips.push(`🧠 <b>${info.cores}C/${info.threads}T</b>`);
  chips.push(`💾 <b>${gb(s.mem.total)}</b> RAM`);
  if (s.disk) chips.push(`🗄 C: <b>${gb(s.disk.total - s.disk.used)}</b> free`);
  const norm = (n) => n.replace(/\(TM\)|\(R\)/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  (info.gpus || []).forEach((g) => {
    const live = (hw.gpus || []).find((x) => norm(x.name) === norm(g) || norm(g).includes(norm(x.name)) || norm(x.name).includes(norm(g)));
    let temp = live && live.temp != null ? live.temp : null;
    if (temp == null && /radeon\(tm\) graphics|radeon graphics|uhd|iris/i.test(g) && hw.cpu && hw.cpu.temp != null) temp = hw.cpu.temp;
    const t = temp != null ? ` <b class="${tempClass(temp)}">${Math.round(temp)}°</b>` : '';
    chips.push(`🎮 ${esc(g.replace(/\(TM\)|NVIDIA |Laptop GPU/g, '').trim())}${t}`);
  });
  (hw.disks || []).forEach((d) => chips.push(`💽 ${esc(d.name.split(' ')[0])} <b>${Math.round(d.temp)}°</b>`));
  if (hw.battery && hw.battery.present) chips.push(`${hw.battery.plugged ? '🔌' : '🔋'} <b>${hw.battery.pct}%</b>`);
  chips.push(`⏱ up <b>${Math.floor(up / 86400)}d ${Math.floor((up % 86400) / 3600)}h</b>`);
  chips.push(`🖥 ${esc(s.host)}`);
  $('chips').innerHTML = chips.map((c) => `<span class="chip">${c}</span>`).join('');
}

function weatherIcon(code, night) {
  if (code === 113) return night ? '🌙' : '☀️';
  if (code === 116) return night ? '☁️' : '⛅';
  if ([119, 122].includes(code)) return '☁️';
  if ([143, 248, 260].includes(code)) return '🌫️';
  if ([200, 386, 389, 392, 395].includes(code)) return '⛈️';
  if ([179, 182, 185, 227, 230, 311, 314, 317, 320, 323, 326, 329, 332, 335, 338, 350, 362, 365, 368, 371, 374, 377].includes(code)) return '❄️';
  if ([176, 263, 266, 281, 284, 293, 296, 353].includes(code)) return '🌦️';
  return '🌧️';
}

function renderWeather(w) {
  if (!w.available) { $('wDesc').textContent = 'offline'; return; }
  const h = new Date().getHours();
  const night = h < 6 || h >= 19;
  $('wPlace').textContent = w.place || 'Weather';
  $('wDesc').textContent = w.desc;
  $('wIcon').textContent = weatherIcon(w.code, night);
  $('wTemp').textContent = `${w.temp}°`;
  $('wFeels').textContent = `feels ${w.feels}° · ${w.humidity}%`;
  $('weatherCard').dataset.open = JSON.stringify({ kind: 'url', url: `https://wttr.in/${encodeURIComponent(w.place || '')}` });
  $('weatherCard').dataset.label = 'forecast';
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
  $('wDays').innerHTML = w.days.map((d) => `<div><span class="d">${day.format(new Date(d.date))}</span><span>${weatherIcon(d.code, false)}</span><span>${d.max}° <span class="muted">${d.min}°</span></span></div>`).join('');
}

function renderCommits(c) {
  if (!c.available) {
    $('cRepos').innerHTML = '<li class="empty">run <span class="mono">proj</span> once to index repos</li>';
    return;
  }
  $('cToday').textContent = c.today;
  $('cWeek').textContent = c.week;
  renderList($('cRepos'), c.repos, (r) => `<li class="clickable" data-open="${attr({ kind: 'repo', path: r.path })}" data-label="${esc(r.repo)} in VS Code"><span class="t mono">${esc(r.repo)}</span><span class="meta">${r.today ? `${r.today} today · ` : ''}${r.week}</span></li>`, 'Quiet week… 🤫');
}

async function loadShortcuts() {
  try {
    const s = await (await fetch('/api/shortcuts')).json();
    if (s.prButton && s.prButton.label) $('prBtnLabel').textContent = s.prButton.label;
    if (s.prLinks && s.prLinks.review) $('reviewHead').dataset.open = JSON.stringify({ kind: 'url', url: s.prLinks.review });
    if (s.prLinks && s.prLinks.mine) $('mineHead').dataset.open = JSON.stringify({ kind: 'url', url: s.prLinks.mine });
    $('tiles').innerHTML = (s.shortcuts || []).map((x) => `<button class="tile" data-open="${attr({ kind: 'shortcut', id: x.id })}" data-label="${esc(x.label)}" title="${esc(x.label)}"><span class="ti">${esc(x.icon || '•')}</span><span class="tl">${esc(x.label)}</span></button>`).join('');
  } catch {}
}

let fun = { jokes: [], ar: [], quotes: [] };
let funIndex = 0;
function rotateFun() {
  const kinds = [
    { list: fun.ar, rtl: true, prefix: '💬 ' },
    { list: fun.jokes, rtl: false, prefix: '💬 ' },
    { list: fun.quotes, rtl: false, prefix: '✨ ' },
  ].filter((k) => k.list && k.list.length);
  if (!kinds.length) return;
  const k = kinds[funIndex++ % kinds.length];
  const el = $('funLine');
  el.classList.add('out');
  setTimeout(() => {
    el.textContent = k.prefix + k.list[Math.floor(Math.random() * k.list.length)];
    el.dir = k.rtl ? 'rtl' : 'ltr';
    el.lang = k.rtl ? 'ar' : 'en';
    el.classList.remove('out');
  }, 800);
}

let lastChips = 0;
async function refresh() {
  try {
    const d = await (await fetch('/api/stats', { cache: 'no-store' })).json();
    const hw = d.hardware || { info: {} };
    renderCpu(d.system, hw);
    renderGpu(hw.gpu || { available: false });
    renderPrs(d.github);
    renderWeather(d.weather);
    renderCommits(d.commits);
    if (d.worktime) { work = d.worktime; renderWorktime(); }
    if (Date.now() - lastChips > 8000 || !$('chips').children.length) {
      renderChips(d.system, hw);
      lastChips = Date.now();
    }
  } catch {}
}

async function init() {
  try { CONFIG = { ...CONFIG, ...(await (await fetch('/api/config')).json()) }; } catch {}
  if (CONFIG.launcher === false) $('launcherCard').hidden = true;
  tick();
  setInterval(tick, 1000);
  loadShortcuts();
  enableDragScroll($('prScroll'));
  refreshWallpaper();
  setInterval(refreshWallpaper, 120000);
  try { fun = await (await fetch('/api/fun')).json(); } catch {}
  rotateFun();
  setInterval(rotateFun, 40000);
  refresh();
  setInterval(refresh, 4000);
}

init();
