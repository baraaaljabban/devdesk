const ago = (h) => new Date(Date.now() - h * 3600_000).toISOString();
const wave = (n, base, amp) => Array.from({ length: n }, (_, i) => Math.max(0, Math.round(base + amp * Math.sin(i / 4) + (Math.random() - 0.5) * amp)));

const review = [
  { repo: 'acme/web-app', number: 482, title: 'feat(auth): add passkey sign-in flow', url: 'https://github.com/acme/web-app/pull/482', updatedAt: ago(1.5), draft: false },
  { repo: 'acme/api', number: 1290, title: 'fix(billing): handle proration on plan downgrade', url: 'https://github.com/acme/api/pull/1290', updatedAt: ago(5), draft: false },
  { repo: 'acme/design-system', number: 77, title: 'chore: bump tokens to v3 and update dark palette', url: 'https://github.com/acme/design-system/pull/77', updatedAt: ago(26), draft: false },
];

const mine = [
  { repo: 'acme/web-app', number: 479, title: 'perf(feed): virtualize timeline list', url: 'https://github.com/acme/web-app/pull/479', updatedAt: ago(3), draft: false },
  { repo: 'acme/mobile', number: 318, title: 'feat(offline): queue writes while disconnected', url: 'https://github.com/acme/mobile/pull/318', updatedAt: ago(30), draft: true },
];

module.exports = {
  config: () => ({ nameAr: 'معلّم', workdayHours: 8, longDayHours: 9 }),
  github: () => ({ available: true, review, mine }),
  weather: () => ({
    available: true, temp: 23, feels: 24, desc: 'Partly cloudy', code: 116, humidity: 61, place: 'Springfield',
    days: [0, 1, 2].map((i) => ({ date: new Date(Date.now() + i * 86400_000).toISOString().slice(0, 10), max: 25 + i, min: 17 + i, code: [116, 113, 176][i] })),
  }),
  commits: () => ({
    available: true, today: 6, week: 38,
    repos: [
      { repo: 'web-app', path: '', today: 4, week: 19 },
      { repo: 'api', path: '', today: 2, week: 11 },
      { repo: 'dotfiles', path: '', today: 0, week: 8 },
    ],
  }),
  worktime: () => ({ today: (5 * 60 + 12) * 60_000, week: (23 * 60 + 40) * 60_000, since: Date.now() - 6 * 3600_000 }),
  wallpaper: () => ({
    available: true,
    version: 'demo-unsplash-1',
    meta: {
      title: 'Golden hour above the clouds',
      place: 'Photo by @nitishm on Unsplash',
      copyright: 'Unsplash License',
      link: 'https://unsplash.com/photos/landscape-photography-of-mountains-with-cloudy-skies-during-golden-hour-RbbdzZBKRDY',
    },
  }),
  wallpaperFile: require('path').join(__dirname, 'demo-assets', 'background.jpg'),
  claudeSessions: () => [
    { id: 'demo-1', widget: true, title: 'Regex for semver tags', cwd: '', project: 'Desktop chat', branch: '', updatedAt: Date.now() - 12 * 60_000 },
    { id: 'demo-2', widget: false, title: 'Add passkey sign-in to web-app', cwd: '', project: 'web-app', branch: 'feat/passkeys', updatedAt: Date.now() - 2 * 3600_000 },
    { id: 'demo-3', widget: false, title: 'Flaky billing proration test', cwd: '', project: 'api', branch: 'fix/proration', updatedAt: Date.now() - 26 * 3600_000 },
    { id: 'demo-4', widget: true, title: 'Explain CSS container queries', cwd: '', project: 'Desktop chat', branch: '', updatedAt: Date.now() - 50 * 3600_000 },
  ],
  claudeMessages: () => ({
    session: { id: 'demo-1', widget: true, title: 'Regex for semver tags', project: 'Desktop chat' },
    messages: [
      { role: 'user', text: 'regex that matches git tags like v1.2.3 and v1.2.3-rc.1' },
      { role: 'assistant', text: 'Try this:\n\n```\n^v\\d+\\.\\d+\\.\\d+(-[0-9A-Za-z.]+)?$\n```\n\nIt matches `v1.2.3` and `v1.2.3-rc.1`, and rejects `1.2.3` (no `v`).' },
      { role: 'user', text: 'and only stable ones?' },
      { role: 'assistant', text: 'Drop the optional part: `^v\\d+\\.\\d+\\.\\d+$`' },
    ],
  }),
  system: () => ({
    cpu: 23, cpuHistory: wave(60, 22, 12), cpuModel: 'AMD Ryzen 7 7840HS', cores: 16,
    mem: { total: 32 * 1024 ** 3, used: 14.2 * 1024 ** 3 },
    disk: { total: 1000 * 1024 ** 3, used: 412 * 1024 ** 3 },
    uptime: 2 * 86400 + 5 * 3600, host: 'devbox',
  }),
  hardware: () => ({
    info: { os: 'Microsoft Windows 11 Pro', build: '26100', cpu: 'AMD Ryzen 7 7840HS', maxMhz: 3800, cores: 8, threads: 16, gpus: ['AMD Radeon 780M', 'NVIDIA GeForce RTX 4060 Laptop GPU'] },
    battery: { present: true, pct: 87, plugged: true },
    gpu: { available: true, name: 'NVIDIA GeForce RTX 4060 Laptop GPU', temp: 58, util: 31, memUsed: 2300, memTotal: 8192, power: 42, clock: 1890, hotspot: 66 },
    cpu: { temp: 64, power: 27, ghz: 4.6 },
    disks: [{ name: 'NVMe SSD', temp: 44 }],
    gpus: [{ name: 'AMD Radeon 780M', temp: null }, { name: 'NVIDIA GeForce RTX 4060 Laptop GPU', temp: 58 }],
    sensorsOnline: true,
  }),
};
