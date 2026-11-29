const fs = require('fs');
const path = require('path');

const DIR = path.join(process.env.LOCALAPPDATA || '', 'devdesk');
const LOG = path.join(DIR, 'worklog.csv');
const HEARTBEAT_MS = 60_000;
const COVER_MS = 150_000;
const KEEP_DAYS = 21;

function append(kind) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.appendFileSync(LOG, `${new Date().toISOString()},${kind}\n`);
}

function readLog() {
  try {
    return fs.readFileSync(LOG, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).map((l) => {
      const [ts, kind] = l.split(',');
      return { t: Date.parse(ts), kind: (kind || '').trim() };
    }).filter((e) => !isNaN(e.t)).sort((a, b) => a.t - b.t);
  } catch {
    return [];
  }
}

function prune() {
  const cutoff = Date.now() - KEEP_DAYS * 86400_000;
  const kept = readLog().filter((e) => e.t >= cutoff);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(LOG, kept.map((e) => `${new Date(e.t).toISOString()},${e.kind}`).join('\n') + '\n');
}

function activeMs(events, from, to) {
  const beats = events.filter((e) => e.kind === 'hb').map((e) => e.t);
  const state = events.filter((e) => e.kind === 'lock' || e.kind === 'unlock');
  let unlocked = true;
  for (const e of state) { if (e.t < from) unlocked = e.kind === 'unlock'; else break; }
  let si = state.findIndex((e) => e.t >= from);
  if (si < 0) si = state.length;
  let bi = 0;
  let total = 0;
  const step = 30_000;
  for (let t = from; t < to; t += step) {
    while (si < state.length && state[si].t <= t) { unlocked = state[si].kind === 'unlock'; si++; }
    if (!unlocked) continue;
    while (bi < beats.length && beats[bi] < t - COVER_MS) bi++;
    if (bi < beats.length && beats[bi] <= t + COVER_MS) total += Math.min(step, to - t);
  }
  return total;
}

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}

function startOfWeek(d = new Date()) {
  const x = new Date(startOfDay(d));
  const day = (x.getDay() + 6) % 7;
  return x.getTime() - day * 86400_000;
}

module.exports = function createWorktime({ onLongDay } = {}) {
  append('hb');
  prune();
  let notifiedDay = null;
  setInterval(() => append('hb'), HEARTBEAT_MS).unref();
  setInterval(prune, 6 * 3600_000).unref();

  return function worktime() {
    const events = readLog();
    const now = Date.now();
    const today = activeMs(events, startOfDay(), now);
    const week = activeMs(events, startOfWeek(), now);
    const firstToday = events.find((e) => e.t >= startOfDay() && (e.kind === 'unlock' || e.kind === 'hb'));
    const result = { today, week, since: firstToday ? firstToday.t : null };
    const dayKey = new Date().toDateString();
    if (onLongDay && today >= 9 * 3600_000 && notifiedDay !== dayKey) {
      notifiedDay = dayKey;
      onLongDay(result);
    }
    return result;
  };
};
