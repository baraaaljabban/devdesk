const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(process.env.LOCALAPPDATA || ROOT, 'devdesk', 'videos');
const STATE = path.join(DIR, 'state.json');
const CONVERT = path.join(ROOT, 'scripts', 'Convert-Video.ps1');
const KEEP = 5;
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v']);

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return fallback; }
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayNumber() {
  const d = new Date();
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
}

module.exports = function createVideo({ config }) {
  fs.mkdirSync(DIR, { recursive: true });
  let downloading = new Map();

  function catalog() {
    const cfg = config();
    if (cfg.videoFolder) {
      try {
        const files = fs.readdirSync(cfg.videoFolder).filter((f) => VIDEO_EXT.has(path.extname(f).toLowerCase())).sort();
        if (files.length) {
          return files.map((f) => ({ id: `local-${f}`, title: path.basename(f, path.extname(f)), local: path.join(cfg.videoFolder, f), credit: 'Your folder' }));
        }
      } catch {}
    }
    const list = readJson(path.join(ROOT, 'data', 'videos.json'), { videos: [] }).videos;
    const want = String(cfg.videoQuality || '720').toLowerCase();
    const qualityOf = (v) => {
      if (want === 'best' || want === '2160') return v.has2160 ? '2160' : v.has1080 ? '1080' : null;
      if (want === '1440' || want === '2k') return v.has2160 ? '1440' : v.has1080 ? '1080' : null;
      if (want === '1080') return v.has1080 ? '1080' : null;
      return '720';
    };
    const usable = list.filter((v) => qualityOf(v));
    return (usable.length ? usable : list).map((v) => {
      const q = qualityOf(v) || '720';
      const source = q === '1440' ? '2160' : q;
      return { ...v, quality: q, file: `${v.id}-${q}`, url: `https://assets.mixkit.co/videos/${v.id}/${v.id}-${source}.mp4`, convert: q === '1440' ? 1440 : 0, credit: 'Mixkit' };
    });
  }

  function perDay() {
    return Math.max(1, Math.min(10, Number(config().videosPerDay) || 4));
  }

  function state() {
    return { mode: 'video', date: '', offset: 0, ...readJson(STATE, {}) };
  }

  function saveState(s) {
    fs.writeFileSync(STATE, JSON.stringify(s));
  }

  function playlist(offsetDelta = 0) {
    const list = catalog();
    if (!list.length) return [];
    const s = state();
    if (s.date !== today()) { s.date = today(); s.offset = 0; }
    s.offset += offsetDelta;
    if (offsetDelta) saveState(s);
    const n = Math.min(perDay(), list.length);
    const start = (((dayNumber() + s.offset) * n) % list.length + list.length) % list.length;
    return Array.from({ length: n }, (_, i) => list[(start + i) % list.length]);
  }

  function cachePath(v) {
    return v.local || path.join(DIR, `${v.file || v.id}.mp4`);
  }

  function prune(keepIds) {
    const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.mp4')).map((f) => ({ f, t: fs.statSync(path.join(DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    files.slice(Math.max(KEEP, keepIds.size + 1)).forEach(({ f }) => { if (!keepIds.has(f)) { try { fs.unlinkSync(path.join(DIR, f)); } catch {} } });
  }

  let queue = Promise.resolve();
  const queued = new Set();
  function fetchAll(items) {
    const keep = new Set(items.map((v) => path.basename(cachePath(v))));
    let added = false;
    for (const v of items) {
      const dest = cachePath(v);
      if (v.local || fs.existsSync(dest) || queued.has(dest)) continue;
      queued.add(dest);
      added = true;
      queue = queue.then(() => download(v)).catch(() => {}).then(() => queued.delete(dest));
    }
    if (added) queue = queue.then(() => prune(keep)).catch(() => {});
  }

  function download(v) {
    if (v.local) return Promise.resolve(v.local);
    const dest = cachePath(v);
    if (fs.existsSync(dest)) return Promise.resolve(dest);
    if (downloading.has(dest)) return downloading.get(dest);
    const work = v.convert ? fetchSource(v).then((src) => convert(src, dest, v.convert)) : fetchTo(v.url, dest);
    const p = work.finally(() => downloading.delete(dest));
    downloading.set(dest, p);
    return p;
  }

  function fetchSource(v) {
    const src = path.join(DIR, `${v.id}-2160.mp4`);
    return fs.existsSync(src) ? Promise.resolve(src) : fetchTo(v.url, src);
  }

  function convert(src, dest, height) {
    const tmp = dest.replace(/\.mp4$/, '.converting.mp4');
    return new Promise((resolve, reject) => {
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', CONVERT, '-In', src, '-Out', tmp, '-Height', String(height), '-Mbps', '20'], { windowsHide: true, timeout: 10 * 60_000 }, (err) => {
        try {
          if (!err && fs.existsSync(tmp) && fs.statSync(tmp).size > 0) {
            fs.renameSync(tmp, dest);
            try { fs.unlinkSync(src); } catch {}
          } else {
            try { fs.unlinkSync(tmp); } catch {}
            fs.renameSync(src, dest);
          }
          resolve(dest);
        } catch (e) { reject(e); }
      });
    });
  }

  function fetchTo(url, dest) {
    const tmp = `${dest}.part`;
    return new Promise((resolve, reject) => {
      const get = (u, hops) => {
        https.get(u, { headers: { 'User-Agent': 'devdesk' } }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) { res.resume(); return get(new URL(res.headers.location, u).toString(), hops + 1); }
          if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
          const out = fs.createWriteStream(tmp);
          res.pipe(out);
          out.on('finish', () => out.close(() => { fs.renameSync(tmp, dest); resolve(dest); }));
          out.on('error', reject);
        }).on('error', reject).setTimeout(60000, function onTimeout() { this.destroy(new Error('timeout')); });
      };
      get(url, 0);
    }).catch((e) => { try { fs.unlinkSync(tmp); } catch {} throw e; });
  }

  async function current({ advance = 0 } = {}) {
    const items = playlist(advance);
    if (!items.length) return { available: false };
    fetchAll(items);
    const speed = Number(config().videoSpeed) || 1;
    return {
      available: true,
      mode: state().mode,
      speed: Math.max(0.5, Math.min(1.5, speed)),
      playlist: items.map((v) => ({
        id: v.id,
        title: v.title,
        credit: v.credit,
        quality: v.quality || null,
        page: v.page || null,
        src: `/api/video/file?id=${encodeURIComponent(v.id)}`,
        ready: Boolean(v.local) || fs.existsSync(cachePath(v)),
      })),
    };
  }

  function setMode(mode) {
    const s = state();
    s.mode = mode === 'photo' ? 'photo' : 'video';
    saveState(s);
    return s.mode;
  }

  function serve(req, res, id) {
    const v = catalog().find((x) => x.id === id);
    const file = v && cachePath(v);
    if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const size = fs.statSync(file).size;
    const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    const type = path.extname(file).toLowerCase() === '.webm' ? 'video/webm' : 'video/mp4';
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'public, max-age=86400' });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400' });
    return fs.createReadStream(file).pipe(res);
  }

  return { current, setMode, serve };
};
