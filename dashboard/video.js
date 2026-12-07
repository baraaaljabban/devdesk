const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(process.env.LOCALAPPDATA || ROOT, 'devdesk', 'videos');
const STATE = path.join(DIR, 'state.json');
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
    const want1080 = String(cfg.videoQuality) === '1080';
    const sharp = want1080 ? list.filter((v) => v.has1080) : [];
    return (sharp.length ? sharp : list).map((v) => {
      const q = want1080 && v.has1080 ? '1080' : '720';
      return { ...v, id: v.id, file: `${v.id}-${q}`, url: `https://assets.mixkit.co/videos/${v.id}/${v.id}-${q}.mp4`, credit: 'Mixkit' };
    });
  }

  function state() {
    return { mode: 'video', date: '', offset: 0, ...readJson(STATE, {}) };
  }

  function saveState(s) {
    fs.writeFileSync(STATE, JSON.stringify(s));
  }

  function pick(offsetDelta = 0) {
    const list = catalog();
    if (!list.length) return null;
    const s = state();
    if (s.date !== today()) { s.date = today(); s.offset = 0; }
    s.offset += offsetDelta;
    if (offsetDelta) saveState(s);
    const idx = ((dayNumber() + s.offset) % list.length + list.length) % list.length;
    return { video: list[idx], next: list[(idx + 1) % list.length] };
  }

  function cachePath(v) {
    return v.local || path.join(DIR, `${v.file || v.id}.mp4`);
  }

  function prune(keepIds) {
    const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.mp4')).map((f) => ({ f, t: fs.statSync(path.join(DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    files.slice(KEEP).forEach(({ f }) => { if (!keepIds.has(f)) { try { fs.unlinkSync(path.join(DIR, f)); } catch {} } });
  }

  function download(v) {
    if (v.local) return Promise.resolve(v.local);
    const dest = cachePath(v);
    if (fs.existsSync(dest)) return Promise.resolve(dest);
    if (downloading.has(dest)) return downloading.get(dest);
    const tmp = `${dest}.part`;
    const p = new Promise((resolve, reject) => {
      const get = (url, hops) => {
        https.get(url, { headers: { 'User-Agent': 'devdesk' } }, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 5) { res.resume(); return get(new URL(res.headers.location, url).toString(), hops + 1); }
          if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode}`)); }
          const out = fs.createWriteStream(tmp);
          res.pipe(out);
          out.on('finish', () => out.close(() => { fs.renameSync(tmp, dest); resolve(dest); }));
          out.on('error', reject);
        }).on('error', reject).setTimeout(60000, function onTimeout() { this.destroy(new Error('timeout')); });
      };
      get(v.url, 0);
    }).catch((e) => { try { fs.unlinkSync(tmp); } catch {} throw e; }).finally(() => downloading.delete(dest));
    downloading.set(dest, p);
    return p;
  }

  async function current({ advance = 0 } = {}) {
    const p = pick(advance);
    if (!p) return { available: false };
    const { video, next } = p;
    let ready = fs.existsSync(cachePath(video));
    if (!ready) download(video).then(() => prune(new Set([path.basename(cachePath(video)), path.basename(cachePath(next))]))).catch(() => {});
    else download(next).catch(() => {});
    return {
      available: true,
      ready,
      mode: state().mode,
      id: video.id,
      title: video.title,
      credit: video.credit,
      page: video.page || null,
      src: `/api/video/file?id=${encodeURIComponent(video.id)}`,
      downloading: !ready,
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
