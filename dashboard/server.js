const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const createHardware = require('./hardware');
const actions = require('./actions');
const createWallpaper = require('./wallpaper');
const createWorktime = require('./worktime');
const renderLock = require('./lock');
const claude = require('./claude');
const { streamChat, isFork } = require('./chat');
const createVideo = require('./video');
const createPerf = require('./perf');

const sessionView = (s) => ({ ...claude.publicSession(s), owned: s.widget || isFork(s.id) });

const PORT = Number(process.env.DEVDESK_PORT || 4317);
const LOG_FILE = path.join(process.env.LOCALAPPDATA || __dirname, 'devdesk', 'server.log');

function logError(kind, err) {
  try {
    fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 1024 * 1024) fs.renameSync(LOG_FILE, `${LOG_FILE}.old`);
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${kind} ${err && err.stack ? err.stack : err}\n`);
  } catch {}
}

process.on('uncaughtException', (e) => logError('uncaughtException', e));
process.on('unhandledRejection', (e) => logError('unhandledRejection', e));
process.on('exit', (code) => logError('exit', `code ${code}`));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(__dirname, 'public');

function run(cmd, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      resolve(err ? null : stdout.toString());
    });
  });
}

function cached(ttlMs, fn) {
  let value = null;
  let at = 0;
  let pending = null;
  return async () => {
    if (value !== null && Date.now() - at < ttlMs) return value;
    if (!pending) {
      pending = fn()
        .then((v) => { value = v; at = Date.now(); return v; })
        .catch(() => value)
        .finally(() => { pending = null; });
    }
    return value !== null ? value : pending;
  };
}

const hardware = createHardware({ run, cached });
const video = createVideo({ config: () => actions.config() });
const perf = createPerf({ onBattery: async () => { const b = await hardware.battery().catch(() => ({})); return Boolean(b.present && !b.plugged); } });
let demoPerf = 'performance';

const DESK_STATE = path.join(path.dirname(LOG_FILE), 'desk.json');
const LIVELY = ['ProgramFiles', 'LOCALAPPDATA']
  .map((v) => path.join(process.env[v] || '', v === 'ProgramFiles' ? 'Lively Wallpaper' : 'Programs\\Lively Wallpaper', 'Lively.exe'))
  .find((p) => fs.existsSync(p));

function deskOff() {
  try { return JSON.parse(fs.readFileSync(DESK_STATE, 'utf8')).off === true; } catch { return false; }
}

function closeWallpaper() {
  if (!LIVELY) return;
  require('child_process').spawn(LIVELY, ['closewp', '--monitor', '-1'], { detached: true, stdio: 'ignore' }).unref();
}
const wallpaper = createWallpaper({ run, cached });

function toast(title, message) {
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'toast.ps1'), b64(title), b64(message)], 15000);
}

const DEMO = process.env.DEVDESK_DEMO === '1';
const demo = DEMO ? require('./demo') : null;

const worktime = DEMO ? demo.worktime : createWorktime({
  onLongDay: (w) => toast('خلص بقى 🌿', `اشتغلت ${Math.floor(w.today / 3600000)} ساعات اليوم. سكّر اللابتوب وروح ارتاح.`),
});

let lastCpu = os.cpus();
let cpuPercent = 0;
const cpuHistory = [];
setInterval(() => {
  const now = os.cpus();
  let idle = 0;
  let total = 0;
  now.forEach((c, i) => {
    const p = lastCpu[i] ? lastCpu[i].times : { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 };
    const t = c.times;
    idle += t.idle - p.idle;
    total += (t.user - p.user) + (t.nice - p.nice) + (t.sys - p.sys) + (t.idle - p.idle) + (t.irq - p.irq);
  });
  lastCpu = now;
  cpuPercent = total > 0 ? Math.round(100 * (1 - idle / total)) : 0;
  cpuHistory.push(cpuPercent);
  if (cpuHistory.length > 60) cpuHistory.shift();
}, 2000).unref();

function system() {
  let disk = null;
  try {
    const s = fs.statfsSync('C:\\');
    const totalB = s.blocks * s.bsize;
    const freeB = s.bavail * s.bsize;
    disk = { total: totalB, used: totalB - freeB };
  } catch {}
  return {
    cpu: cpuPercent,
    cpuHistory,
    cpuModel: (os.cpus()[0] || {}).model,
    cores: os.cpus().length,
    mem: { total: os.totalmem(), used: os.totalmem() - os.freemem() },
    disk,
    uptime: os.uptime(),
    host: os.hostname(),
  };
}

async function searchPrs(flag) {
  const out = await run('gh', ['search', 'prs', flag, '@me', '--state', 'open', '--limit', '25',
    '--json', 'repository,number,title,url,updatedAt,isDraft'], 15000);
  if (out === null) return null;
  try {
    return JSON.parse(out).map((p) => ({
      repo: p.repository.nameWithOwner,
      number: p.number,
      title: p.title,
      url: p.url,
      updatedAt: p.updatedAt,
      draft: p.isDraft,
    }));
  } catch { return null; }
}

const github = cached(120_000, async () => {
  const [mine, review] = await Promise.all([searchPrs('--author'), searchPrs('--review-requested')]);
  return { available: mine !== null || review !== null, mine: mine || [], review: review || [] };
});

const weather = cached(30 * 60_000, async () => {
  const res = await fetch('https://wttr.in/?format=j1', { headers: { 'User-Agent': 'curl/8' }, signal: AbortSignal.timeout(8000) });
  const j = await res.json();
  const c = j.current_condition[0];
  const area = (j.nearest_area || [])[0];
  return {
    available: true,
    temp: Number(c.temp_C),
    feels: Number(c.FeelsLikeC),
    desc: c.weatherDesc[0].value,
    code: Number(c.weatherCode),
    humidity: Number(c.humidity),
    place: area ? area.areaName[0].value : '',
    days: (j.weather || []).slice(0, 3).map((d) => ({ date: d.date, max: Number(d.maxtempC), min: Number(d.mintempC), code: Number((d.hourly[4] || d.hourly[0]).weatherCode) })),
  };
});

const commits = cached(10 * 60_000, async () => {
  const cache = path.join(ROOT, 'terminal', '.projects');
  if (!fs.existsSync(cache)) return { available: false, today: 0, week: 0, repos: [] };
  const repos = fs.readFileSync(cache, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const email = ((await run('git', ['config', '--global', 'user.email'])) || '').trim();
  const name = ((await run('git', ['config', '--global', 'user.name'])) || '').trim();
  const author = email || name;
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const results = [];
  const queue = repos.slice();
  async function worker() {
    while (queue.length) {
      const repo = queue.shift();
      const out = await run('git', ['-C', repo, 'log', '--all', '--since=7.days', `--author=${author}`, '--format=%ct'], 6000);
      if (!out) continue;
      const times = out.split('\n').filter(Boolean).map((t) => Number(t) * 1000);
      if (!times.length) continue;
      results.push({ repo: path.basename(repo), path: repo, week: times.length, today: times.filter((t) => t >= startOfDay.getTime()).length });
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  results.sort((a, b) => b.today - a.today || b.week - a.week);
  return {
    available: true,
    today: results.reduce((s, r) => s + r.today, 0),
    week: results.reduce((s, r) => s + r.week, 0),
    repos: results.slice(0, 5),
  };
});

function fun() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'fun.json'), 'utf8').replace(/^\uFEFF/, '')); }
  catch { return { jokes: [], ar: [], quotes: [] }; }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.json': 'application/json' };

function send(res, code, body, type = 'application/json', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const ALLOWED_ORIGINS = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 10_000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/stats') {
      if (DEMO) {
        return send(res, 200, { now: Date.now(), system: demo.system(), hardware: demo.hardware(), github: demo.github(), weather: demo.weather(), commits: demo.commits(), worktime: demo.worktime() });
      }
      const [g, w, c, h] = await Promise.all([
        github(),
        weather().catch(() => ({ available: false })),
        commits(),
        hardware(),
      ]);
      return send(res, 200, { now: Date.now(), system: system(), hardware: h, github: g, weather: w || { available: false }, commits: c, worktime: worktime() });
    }
    if (url.pathname === '/lock') {
      const [g, w, c, wp] = DEMO
        ? [demo.github(), demo.weather(), demo.commits(), demo.wallpaper()]
        : await Promise.all([github(), weather().catch(() => ({ available: false })), commits(), wallpaper.summary()]);
      return send(res, 200, renderLock({ github: g, weather: w || { available: false }, commits: c, worktime: worktime(), wallpaper: wp, fun: fun() }), 'text/html; charset=utf-8');
    }
    if (url.pathname === '/api/fun') return send(res, 200, fun());
    if (url.pathname === '/api/config') return send(res, 200, DEMO ? demo.config() : actions.config());
    if (url.pathname === '/api/shortcuts') return send(res, 200, actions.shortcuts({ exampleOnly: DEMO }));
    if (url.pathname === '/api/wallpaper') return send(res, 200, DEMO ? demo.wallpaper() : await wallpaper.summary());
    if (url.pathname === '/api/wallpaper/image') {
      if (!DEMO) return wallpaper.serveImage(res);
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
      return fs.createReadStream(demo.wallpaperFile).pipe(res);
    }
    const trusted = () => req.method === 'POST' && req.headers['x-devdesk'] === '1' && (!req.headers.origin || ALLOWED_ORIGINS.has(req.headers.origin));
    if (url.pathname === '/api/open') {
      if (DEMO) return send(res, 200, { ok: true, demo: true });
      if (!trusted()) return send(res, 403, { error: 'forbidden' });
      actions.perform(await readBody(req));
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/video') {
      if (DEMO) return send(res, 200, { available: false });
      const [v, h] = await Promise.all([video.current(), hardware()]);
      const onBattery = Boolean(h.battery && h.battery.present && !h.battery.plugged);
      return send(res, 200, { ...v, onBattery, playOnBattery: Boolean(actions.config().videoOnBattery) });
    }
    if (url.pathname === '/api/video/file') return video.serve(req, res, url.searchParams.get('id'));
    if (url.pathname === '/api/video/next') {
      if (!trusted()) return send(res, 403, { error: 'forbidden' });
      return send(res, 200, await video.current({ advance: 1 }));
    }
    if (url.pathname === '/api/video/mode') {
      if (!trusted()) return send(res, 403, { error: 'forbidden' });
      const b = await readBody(req);
      return send(res, 200, { mode: video.setMode(b.mode) });
    }
    if (url.pathname === '/api/desk/off') {
      if (!trusted()) return send(res, 403, { error: 'forbidden' });
      if (DEMO) return send(res, 200, { ok: true, demo: true });
      fs.mkdirSync(path.dirname(DESK_STATE), { recursive: true });
      fs.writeFileSync(DESK_STATE, JSON.stringify({ off: true, at: new Date().toISOString() }));
      send(res, 200, { ok: true });
      setTimeout(closeWallpaper, 600);
      return undefined;
    }
    if (url.pathname === '/api/perf') {
      if (req.method === 'GET') return send(res, 200, DEMO ? { available: true, mode: demoPerf, onBattery: false, modes: ['silent', 'performance', 'turbo'] } : await perf.status());
      if (!trusted()) return send(res, 403, { error: 'forbidden' });
      const b = await readBody(req);
      if (DEMO) { demoPerf = ['silent', 'performance', 'turbo'].includes(b.mode) ? b.mode : demoPerf; return send(res, 200, { ok: true, available: true, mode: demoPerf, modes: ['silent', 'performance', 'turbo'] }); }
      return send(res, 200, await perf.set(String(b.mode || '')));
    }
    if (url.pathname === '/api/client-error') {
      if (!trusted()) return send(res, 403, { error: 'forbidden' });
      const b = await readBody(req);
      logError('client', `${b.kind}: ${b.msg} @ ${b.src}:${b.line}:${b.col}\n${b.stack}\n${b.ua}`);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/claude/sessions') {
      return send(res, 200, DEMO ? demo.claudeSessions() : claude.listSessions(15).map(sessionView));
    }
    if (url.pathname === '/api/claude/messages') {
      if (DEMO) return send(res, 200, demo.claudeMessages(url.searchParams.get('id')));
      const s = claude.findSession(url.searchParams.get('id'));
      if (!s) return send(res, 404, { error: 'unknown session' });
      return send(res, 200, { session: sessionView(s), messages: claude.readMessages(s, 200) });
    }
    if (url.pathname === '/api/claude/chat') {
      if (!trusted()) return send(res, 403, { error: 'forbidden' });
      const body = await readBody(req);
      const message = String(body.message || '').trim();
      if (!message || message.length > 8000) return send(res, 400, { error: 'empty or too long' });
      if (DEMO) {
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
        res.write(`${JSON.stringify({ type: 'session', id: 'demo-live' })}\n`);
        const words = 'This is demo mode, so this reply is canned. In your own setup the card streams real answers from Claude Code.'.split(' ');
        let i = 0;
        const timer = setInterval(() => {
          if (i < words.length) { res.write(`${JSON.stringify({ type: 'delta', text: (i ? ' ' : '') + words[i++] })}\n`); return; }
          clearInterval(timer);
          res.end(`${JSON.stringify({ type: 'done' })}\n`);
        }, 60);
        return undefined;
      }
      let sessionId = null;
      let cwd = null;
      let fork = false;
      if (body.sessionId) {
        const s = claude.findSession(body.sessionId);
        if (!s) return send(res, 400, { error: 'that session no longer exists' });
        sessionId = s.id;
        if (!s.widget) {
          if (!fs.existsSync(s.cwd)) return send(res, 400, { error: 'that session\'s folder no longer exists' });
          cwd = s.cwd;
          fork = !isFork(s.id);
        }
      }
      return streamChat({ message, sessionId, cwd, fork, model: actions.config().chatModel }, res);
    }
    if (url.pathname === '/health') return send(res, 200, { ok: true }, 'application/json', { 'Access-Control-Allow-Origin': '*' });
    const file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) return send(res, 404, { error: 'not found' });
    return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    return send(res, 500, { error: String(e && e.message) });
  }
});

server.on('error', (e) => {
  logError('server', e);
  if (e.code === 'EADDRINUSE') process.exit(0);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`devdesk dashboard on http://localhost:${PORT}`);
  if (!DEMO) { github(); weather().catch(() => {}); commits(); hardware(); }
  if (!DEMO && deskOff()) [20_000, 90_000].forEach((ms) => setTimeout(() => { if (deskOff()) closeWallpaper(); }, ms).unref());
});
