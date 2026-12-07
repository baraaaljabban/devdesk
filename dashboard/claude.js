const fs = require('fs');
const os = require('os');
const path = require('path');

const PROJECTS = path.join(os.homedir(), '.claude', 'projects');
const CHAT_DIR = path.resolve(process.env.LOCALAPPDATA || os.homedir(), 'devdesk', 'chat');
const CHUNK = 256 * 1024;
const parsed = new Map();

function forkIds() {
  try { return new Set(JSON.parse(fs.readFileSync(path.join(path.dirname(CHAT_DIR), 'forks.json'), 'utf8'))); }
  catch { return new Set(); }
}

function readSlice(file, start, length) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(length);
    const n = fs.readSync(fd, buf, 0, length, start);
    return buf.subarray(0, n).toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
}

function jsonLines(text, dropFirst) {
  const lines = text.split('\n');
  if (dropFirst) lines.shift();
  return lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

function cleanPrompt(text) {
  return String(text || '')
    .replace(/<(system-reminder|command-[a-z-]+|local-command-[a-z-]+|ide_[a-z_]+|task-notification)[^>]*>[\s\S]*?<\/\1>/g, '')
    .trim();
}

function promptText(entry) {
  if (!entry || entry.isMeta || entry.isCompactSummary || entry.isVisibleInTranscriptOnly) return '';
  const c = entry && entry.message && entry.message.content;
  const parts = typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter((p) => p.type === 'text').map((p) => p.text) : [];
  const text = parts.map(cleanPrompt)
    .filter((t) => t && !/^<[a-z-]+[\s>]/i.test(t) && !/^\[Request interrupted/i.test(t) && !/^Base directory for this skill:/i.test(t) && !/^Caveat: The messages below/i.test(t))
    .join('\n\n');
  return text.trim();
}

function parseSession(file, stat) {
  const head = jsonLines(readSlice(file, 0, Math.min(CHUNK, stat.size)), false);
  const tail = stat.size > CHUNK ? jsonLines(readSlice(file, stat.size - CHUNK, CHUNK), true) : head;
  const all = head.concat(tail);
  const firstUser = head.find((e) => e.type === 'user' && !e.isSidechain && e.cwd);
  const titles = all.filter((e) => e.type === 'custom-title' || e.type === 'ai-title' || e.type === 'summary');
  const lastTitle = titles.length ? titles[titles.length - 1] : null;
  const firstPrompt = head.filter((e) => e.type === 'user' && !e.isSidechain).map(promptText).find(Boolean);
  const title = (lastTitle && (lastTitle.customTitle || lastTitle.aiTitle || lastTitle.title || lastTitle.summary)) || firstPrompt || '';
  if (!firstUser || !title) return null;
  const scratch = /scratch-workspaces/i.test(firstUser.cwd);
  const widget = path.resolve(firstUser.cwd).toLowerCase() === CHAT_DIR.toLowerCase();
  return {
    id: path.basename(file, '.jsonl'),
    file,
    widget,
    title: title.length > 90 ? `${title.slice(0, 87)}…` : title,
    cwd: firstUser.cwd,
    project: widget ? 'Desktop chat' : scratch ? 'No folder' : path.basename(firstUser.cwd),
    branch: firstUser.gitBranch && firstUser.gitBranch !== 'HEAD' ? firstUser.gitBranch : '',
    sizeKb: Math.round(stat.size / 1024),
    updatedAt: stat.mtimeMs,
  };
}

function listSessions(limit = 8) {
  let files = [];
  try {
    for (const dir of fs.readdirSync(PROJECTS, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const full = path.join(PROJECTS, dir.name);
      for (const f of fs.readdirSync(full)) {
        if (!f.endsWith('.jsonl')) continue;
        const file = path.join(full, f);
        try { files.push({ file, stat: fs.statSync(file) }); } catch {}
      }
    }
  } catch {
    return [];
  }
  files.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
  const out = [];
  const seen = new Set();
  for (const { file, stat } of files) {
    if (out.length >= limit) break;
    const key = `${file}:${stat.mtimeMs}:${stat.size}`;
    if (!parsed.has(key)) {
      let s = null;
      try { s = parseSession(file, stat); } catch {}
      parsed.set(key, s);
    }
    const s = parsed.get(key);
    if (!s) continue;
    const dedupe = `${s.project}|${s.title}|${forkIds().has(s.id) ? 'fork' : ''}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push(s);
  }
  if (parsed.size > 500) parsed.clear();
  return out;
}

function findSession(id) {
  return listSessions(40).find((s) => s.id === id) || null;
}

function assistantText(entry) {
  const c = entry && entry.message && entry.message.content;
  if (!Array.isArray(c)) return typeof c === 'string' ? c : '';
  return c.filter((p) => p.type === 'text').map((p) => p.text).join('\n').trim();
}

const messageCache = new Map();

function clip(text, max) {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function readMessages(session, limit = 200) {
  const stat = fs.statSync(session.file);
  const key = `${session.file}:${stat.mtimeMs}:${stat.size}`;
  if (!messageCache.has(key)) {
    const out = [];
    let steps = [];
    const flush = () => {
      if (!steps.length) return;
      const final = steps.pop();
      out.push({ role: 'assistant', text: clip(final, 12000), steps: steps.map((s) => clip(s, 3000)) });
      steps = [];
    };
    const pushUser = (t) => { flush(); out.push({ role: 'user', text: clip(t, 4000) }); };
    for (const line of fs.readFileSync(session.file, 'utf8').split('\n')) {
      if (!line) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (e.isSidechain) continue;
      if (e.type === 'user') {
        const t = promptText(e);
        if (t) pushUser(t);
      } else if (e.type === 'attachment' && e.attachment && e.attachment.type === 'queued_command') {
        const t = cleanPrompt(e.attachment.prompt);
        if (t && !/^<[a-z-]+[\s>]/i.test(t)) pushUser(t);
      } else if (e.type === 'assistant') {
        const t = assistantText(e);
        if (t) steps.push(t);
      }
    }
    flush();
    if (messageCache.size > 20) messageCache.clear();
    messageCache.set(key, out);
  }
  return messageCache.get(key).slice(-limit);
}

const publicSession = ({ file, ...rest }) => rest;

module.exports = { listSessions, findSession, readMessages, publicSession, CHAT_DIR };
