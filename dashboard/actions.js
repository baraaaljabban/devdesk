const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const CODE = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'Code.exe');

const expand = (s) => s.replace(/%([^%]+)%/g, (_, k) => process.env[k] || '');

function launch(cmd, args = []) {
  const p = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  p.on('error', () => {});
  p.unref();
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
}

function readLocal(name, exampleOnly = false) {
  const files = exampleOnly ? [`${name}.example.json`] : [`${name}.json`, `${name}.example.json`];
  for (const file of files) {
    try { return readJson(path.join(ROOT, 'data', file)); } catch {}
  }
  return null;
}

function shortcuts({ exampleOnly = false } = {}) {
  return readLocal('shortcuts', exampleOnly) || { shortcuts: [] };
}

function config() {
  return { nameAr: '', workdayHours: 8, longDayHours: 9, chatModel: 'sonnet', ...(readLocal('config') || {}) };
}

function knownRepos() {
  try {
    return fs.readFileSync(path.join(ROOT, 'terminal', '.projects'), 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
  } catch { return []; }
}

function openUrl(url) {
  if (typeof url !== 'string' || !/^https:\/\/[^\s"]+$/i.test(url)) throw new Error('only https urls');
  launch('rundll32.exe', ['url.dll,FileProtocolHandler', url]);
}

function openShortcut(s) {
  if (s.url) return openUrl(s.url);
  if (s.app) return launch('explorer.exe', [`shell:AppsFolder\\${s.app}`]);
  if (s.folder) return launch('explorer.exe', [expand(s.folder)]);
  if (s.code) return launch(CODE, [expand(s.code)]);
  throw new Error('shortcut has no target');
}

const BUILTIN = {
  taskmgr: () => launch('taskmgr.exe'),
  calendar: () => openUrl('https://calendar.google.com'),
  'claude-app': () => launch('rundll32.exe', ['url.dll,FileProtocolHandler', 'claude://claude.ai/new']),
  'claude-terminal': () => launch('wt.exe', ['-d', os.homedir(), 'claude']),
};

function resumeInTerminal(id) {
  const s = require('./claude').findSession(id);
  if (!s) throw new Error('unknown session');
  const dir = fs.existsSync(s.cwd) ? s.cwd : os.homedir();
  launch('wt.exe', ['-d', dir, 'claude', '--resume', s.id]);
}

function perform(body) {
  switch (body && body.kind) {
    case 'url':
      return openUrl(body.url);
    case 'shortcut': {
      const s = shortcuts().shortcuts.find((x) => x.id === body.id);
      if (!s) throw new Error('unknown shortcut');
      return openShortcut(s);
    }
    case 'pulls':
      return openUrl(shortcuts().prButton?.url || 'https://github.com/pulls');
    case 'repo': {
      if (!knownRepos().includes(body.path)) throw new Error('unknown repo');
      return launch(CODE, [body.path]);
    }
    case 'claude-resume':
      return resumeInTerminal(String(body.id || ''));
    case 'builtin': {
      const fn = BUILTIN[body.id];
      if (!fn) throw new Error('unknown builtin');
      return fn();
    }
    default:
      throw new Error('unknown action');
  }
}

module.exports = { perform, shortcuts, config };
