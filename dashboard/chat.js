const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { CHAT_DIR } = require('./claude');

const SYSTEM = [
  'You are Claude, answering from a small chat card on the user\'s desktop dashboard.',
  'Keep replies short and easy to skim: a few sentences or a short list.',
  'Reply in the user\'s language; when they write Arabic, use Levantine Arabic.',
  'You have no tools in this card. If they need real work done on their machine, suggest opening the session in the terminal from the card.',
].join(' ');

let claudeExe = null;
function resolveClaude() {
  if (claudeExe) return claudeExe;
  try {
    claudeExe = execFileSync('where.exe', ['claude'], { windowsHide: true }).toString().split(/\r?\n/).find((l) => /\.exe$/i.test(l.trim())).trim();
  } catch {
    claudeExe = 'claude';
  }
  return claudeExe;
}

const FORKS_FILE = path.join(path.dirname(CHAT_DIR), 'forks.json');
let forks = null;
function loadForks() {
  if (!forks) {
    try { forks = new Set(JSON.parse(fs.readFileSync(FORKS_FILE, 'utf8'))); } catch { forks = new Set(); }
  }
  return forks;
}
function addFork(id) {
  const set = loadForks();
  set.add(id);
  try { fs.writeFileSync(FORKS_FILE, JSON.stringify([...set].slice(-500))); } catch {}
}
const isFork = (id) => loadForks().has(id);

let active = null;

function streamChat({ message, sessionId, cwd, fork, model }, res) {
  fs.mkdirSync(CHAT_DIR, { recursive: true });
  if (active) { try { active.kill(); } catch {} active = null; }

  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--tools', '', '--strict-mcp-config', '--setting-sources', 'project',
    '--append-system-prompt', SYSTEM];
  if (model) args.push('--model', model);
  if (sessionId) args.push('--resume', sessionId);
  if (sessionId && fork) args.push('--fork-session');
  const workDir = cwd || CHAT_DIR;

  res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  const send = (obj) => { try { res.write(`${JSON.stringify(obj)}\n`); } catch {} };

  const child = spawn(resolveClaude(), args, { cwd: workDir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  active = child;
  let buffer = '';
  let full = '';
  let errText = '';
  let finished = false;

  const finish = (extra = {}) => {
    if (finished) return;
    finished = true;
    if (extra.error) {
      const oneLine = String(extra.error).replace(/\s+/g, ' ').trim();
      extra.error = /prompt is too long|context.*(limit|length)/i.test(oneLine)
        ? 'this session is too big to continue here, open it in the terminal instead'
        : oneLine.length > 220 ? `${oneLine.slice(0, 217)}…` : oneLine;
    }
    send({ type: 'done', text: full, ...extra });
    res.end();
    if (active === child) active = null;
  };

  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      if (e.type === 'system' && e.subtype === 'init') {
        if (cwd) addFork(e.session_id);
        send({ type: 'session', id: e.session_id, model: e.model, forked: Boolean(sessionId && fork) });
      }
      else if (e.type === 'stream_event' && e.event && e.event.type === 'content_block_delta' && e.event.delta && e.event.delta.text) {
        full += e.event.delta.text;
        send({ type: 'delta', text: e.event.delta.text });
      } else if (e.type === 'result') {
        if (!full && typeof e.result === 'string') full = e.result;
        finish(e.is_error ? { error: e.result || 'Claude returned an error' } : {});
      }
    }
  });
  child.stderr.on('data', (c) => { errText += c.toString('utf8'); });
  child.on('error', (e) => finish({ error: `could not start claude: ${e.message}` }));
  child.on('close', (code) => finish(code ? { error: (errText.trim().split('\n').pop() || `claude exited with ${code}`) } : {}));
  res.on('close', () => { if (!finished) { finished = true; try { child.kill(); } catch {} } });

  child.stdin.end(message);
}

module.exports = { streamChat, isFork };
