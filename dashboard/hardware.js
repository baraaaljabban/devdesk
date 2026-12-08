const fs = require('fs');
const path = require('path');

const SENSORS = path.join(process.env.LOCALAPPDATA || '', 'devdesk', 'sensors.json');

module.exports = function createHardware({ run, cached }) {
  const staticInfo = cached(24 * 3600_000, async () => {
    const ps = [
      '$o = Get-CimInstance Win32_OperatingSystem',
      '$c = Get-CimInstance Win32_Processor | Select-Object -First 1',
      '[pscustomobject]@{ os = $o.Caption; build = $o.BuildNumber; cpu = $c.Name.Trim(); maxMhz = $c.MaxClockSpeed; cores = $c.NumberOfCores; threads = $c.NumberOfLogicalProcessors; gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object Name) } | ConvertTo-Json -Compress',
    ].join('; ');
    const out = await run('powershell.exe', ['-NoProfile', '-Command', ps], 20000);
    if (!out) throw new Error('no info');
    return JSON.parse(out);
  });

  const battery = cached(60_000, async () => {
    const out = await run('powershell.exe', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Battery | Select-Object EstimatedChargeRemaining, BatteryStatus | ConvertTo-Json -Compress'], 10000);
    if (!out || !out.trim()) return { present: false };
    const raw = JSON.parse(out);
    const b = Array.isArray(raw) ? raw[0] : raw;
    return { present: true, pct: b.EstimatedChargeRemaining, plugged: b.BatteryStatus !== 1 };
  });

  const gpu = cached(10_000, async () => {
    const out = await run('nvidia-smi', ['--query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw,clocks.gr', '--format=csv,noheader,nounits'], 6000);
    if (!out) return { available: false };
    const num = (v) => (v === undefined || isNaN(Number(v)) ? null : Number(v));
    const [name, temp, util, memUsed, memTotal, power, clock] = out.trim().split(/\r?\n/)[0].split(',').map((s) => s.trim());
    return { available: true, name, temp: num(temp), util: num(util), memUsed: num(memUsed), memTotal: num(memTotal), power: num(power), clock: num(clock) };
  });

  function sensors() {
    try {
      const s = JSON.parse(fs.readFileSync(SENSORS, 'utf8').replace(/^﻿/, ''));
      return Date.now() - s.at > 30_000 ? null : s;
    } catch {
      return null;
    }
  }

  hardware.battery = battery;
  return hardware;

  async function hardware() {
    const [info, bat] = await Promise.all([staticInfo().catch(() => ({})), battery().catch(() => ({ present: false }))]);
    const onBattery = bat.present && !bat.plugged;
    const s = sensors() || {};
    const g = onBattery ? { available: false, sleeping: true } : { ...(await gpu().catch(() => ({ available: false }))) };
    const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
    const gpus = list(s.gpus);
    const nv = gpus.find((x) => g.name && x.name === g.name) || gpus.find((x) => /nvidia|geforce|rtx/i.test(x.name));
    if (g.available && nv && nv.temp != null) { g.temp = nv.temp; g.hotspot = nv.hotspot; }
    const disks = list(s.disks);
    return {
      info: info || {},
      battery: bat,
      gpu: g,
      cpu: { temp: s.cpuTemp ?? null, power: s.cpuPower ?? null, ghz: s.cpuClock ? Number((s.cpuClock / 1000).toFixed(2)) : null },
      disks,
      gpus,
      sensorsOnline: s.at != null,
    };
  }
};
