const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'Set-PerfMode.ps1');
const DIR = path.join(process.env.LOCALAPPDATA || ROOT, 'devdesk');
const STATE = path.join(DIR, 'perf.json');
const REQUEST = path.join(DIR, 'perf-request.txt');
const RESULT = path.join(DIR, 'perf-result.json');
const TASK = 'devdesk-perfmode';
const MODES = ['silent', 'performance', 'turbo'];
const AC_MODES = { 1: 'silent', 2: 'performance', 3: 'turbo' };
const AC_KEY = 'HKLM\\SOFTWARE\\ASUS\\Armoury Crate Service\\ThrottlePlugin\\ROG ATKStatus';

function run(cmd, args, timeout = 20000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { windowsHide: true, timeout }, (err, stdout) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(stdout || '').trim() });
    });
  });
}

const ps = (args) => run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, ...args]);

function parse(out) {
  try { return JSON.parse(out.split(/\r?\n/).filter(Boolean).pop()); } catch { return null; }
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); } catch { return null; }
}

module.exports = function createPerf({ onBattery }) {
  let support = null;

  function available() {
    if (!support) support = ps(['-Mode', 'status']).then((r) => Boolean((parse(r.out) || {}).available));
    return support;
  }

  async function armouryMode(battery) {
    const r = await run('reg', ['query', AC_KEY], 5000);
    if (r.code) return null;
    const m = new RegExp(`${battery ? 'ThrottleModeOnDC' : 'ThrottleModeOnAC'}\\s+REG_DWORD\\s+0x([0-9a-f]+)`, 'i').exec(r.out);
    return m ? AC_MODES[parseInt(m[1], 16)] || null : null;
  }

  async function status() {
    if (!(await available())) return { available: false };
    const battery = await onBattery();
    const saved = readJson(STATE);
    const mode = (await armouryMode(battery)) || (saved && MODES.includes(saved.mode) ? saved.mode : null);
    return { available: true, mode, onBattery: battery, modes: MODES };
  }

  async function viaTask(mode) {
    const q = await run('schtasks', ['/query', '/tn', TASK], 5000);
    if (q.code) return null;
    try { fs.unlinkSync(RESULT); } catch {}
    fs.writeFileSync(REQUEST, mode);
    await run('schtasks', ['/run', '/tn', TASK], 5000);
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 250));
      const res = readJson(RESULT);
      if (res) return res;
    }
    return { ok: false, error: 'timed out' };
  }

  let busy = Promise.resolve();
  function set(mode) {
    const job = busy.then(async () => {
      if (!MODES.includes(mode)) return { ok: false, error: 'unknown mode' };
      if (!(await available())) return { ok: false, error: 'not supported on this PC' };
      const r = await ps(['-Mode', mode]);
      let res = parse(r.out) || { ok: false, error: `exit ${r.code}` };
      if (!res.ok && r.code === 5) res = (await viaTask(mode)) || { ok: false, error: 'needs admin: run install\\perfmode.ps1 once as administrator' };
      if (res.ok) {
        fs.mkdirSync(DIR, { recursive: true });
        fs.writeFileSync(STATE, JSON.stringify({ mode, at: new Date().toISOString() }));
      }
      return { ...res, ...(await status()) };
    });
    busy = job.catch(() => {});
    return job;
  }

  return { status, set, MODES };
};
