const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function weatherIcon(code, night) {
  if (code === 113) return night ? '🌙' : '☀️';
  if (code === 116) return night ? '☁️' : '⛅';
  if ([119, 122].includes(code)) return '☁️';
  if ([143, 248, 260].includes(code)) return '🌫️';
  if ([200, 386, 389, 392, 395].includes(code)) return '⛈️';
  if ([176, 263, 266, 281, 284, 293, 296, 353].includes(code)) return '🌦️';
  return '🌧️';
}

function hm(ms) {
  const m = Math.floor((ms || 0) / 60000);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

const pick = (list) => (list && list.length ? list[Math.floor(Math.random() * list.length)] : '');

module.exports = function renderLock({ github, weather, commits, worktime, wallpaper, fun }) {
  const review = (github && github.review) || [];
  const mine = (github && github.mine) || [];
  const h = new Date().getHours();
  const night = h < 6 || h >= 19;
  const bg = wallpaper && wallpaper.available ? `/api/wallpaper/image?v=${encodeURIComponent(wallpaper.version)}` : '';
  const prItems = review.slice(0, 3).map((p) => `<li><span class="dot"></span><span class="t">${esc(p.title)}</span><span class="r">${esc(p.repo.split('/').pop())}#${p.number}</span></li>`).join('');
  const joke = pick(fun && fun.ar);
  const updated = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date());

  return `<!doctype html>
<html><head><meta charset="utf-8"><title>devdesk lock</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 2560px; height: 1440px; overflow: hidden; background: #0b0c12; color: #fff; font-family: "Segoe UI Variable Display", "Segoe UI", sans-serif; }
  .bg { position: absolute; inset: 0; background: ${bg ? `#0b0c12 url("${bg}") center / cover no-repeat` : 'radial-gradient(ellipse at 20% 10%, #2a2470 0%, transparent 55%), radial-gradient(ellipse at 85% 90%, #0f5a73 0%, transparent 50%), linear-gradient(160deg, #0d0f1f, #07080d)'}; }
  .shade { position: absolute; inset: 0; background: linear-gradient(270deg, rgba(5,6,12,0.72) 0%, rgba(5,6,12,0.35) 30%, transparent 55%), linear-gradient(0deg, rgba(5,6,12,0.45), transparent 35%); }
  .panel { position: absolute; right: 120px; top: 50%; transform: translateY(-46%); width: 760px; display: flex; flex-direction: column; gap: 34px; text-shadow: 0 2px 12px rgba(0,0,0,0.5); }
  .label { font-size: 22px; letter-spacing: 0.18em; text-transform: uppercase; color: rgba(255,255,255,0.65); font-weight: 600; }
  .big { display: flex; align-items: baseline; gap: 22px; }
  .big b { font-size: 132px; font-weight: 300; line-height: 0.9; }
  .big span { font-size: 34px; color: rgba(255,255,255,0.85); line-height: 1.2; }
  .big.zero b { color: #8af0c2; }
  ul { list-style: none; display: flex; flex-direction: column; gap: 14px; }
  li { display: grid; grid-template-columns: 14px 1fr auto; gap: 16px; align-items: center; font-size: 27px; padding: 14px 20px; border-radius: 16px; background: rgba(10, 12, 20, 0.55); border: 1px solid rgba(255,255,255,0.1); }
  li .dot { width: 12px; height: 12px; border-radius: 50%; background: #ffd166; box-shadow: 0 0 12px #ffd166; }
  li .t { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  li .r { font-family: Consolas, monospace; font-size: 21px; color: rgba(255,255,255,0.6); }
  .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
  .stat { padding: 22px 24px; border-radius: 20px; background: rgba(10, 12, 20, 0.55); border: 1px solid rgba(255,255,255,0.1); min-width: 0; }
  .stat b { display: block; font-size: 44px; font-weight: 400; line-height: 1.1; white-space: nowrap; }
  .emoji { font-family: "Segoe UI Emoji", sans-serif; }
  .stat small { display: block; margin-top: 6px; font-size: 21px; color: rgba(255,255,255,0.65); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .joke { direction: rtl; font-size: 30px; line-height: 1.5; color: rgba(255,255,255,0.88); font-family: "Segoe UI", "Arial", sans-serif; }
  .foot { font-size: 19px; color: rgba(255,255,255,0.45); }
</style></head>
<body>
  <div class="bg"></div><div class="shade"></div>
  <section class="panel">
    <div class="label">While you were away</div>
    <div class="big${review.length ? '' : ' zero'}"><b>${review.length}</b><span>${review.length ? `PR${review.length > 1 ? 's' : ''} waiting for<br>your review` : 'nothing waiting<br>for your review ✨'}</span></div>
    ${prItems ? `<ul>${prItems}</ul>` : ''}
    <div class="stats">
      <div class="stat"><b>${hm(worktime && worktime.today)}</b><small>worked today</small></div>
      <div class="stat"><b>${commits && commits.available ? commits.today : '–'}</b><small>commits today</small></div>
      <div class="stat"><b>${weather && weather.available ? `<span class="emoji">${weatherIcon(weather.code, night)}</span> ${weather.temp}°` : '–'}</b><small>${weather && weather.available ? esc(weather.place) : 'weather'}</small></div>
    </div>
    ${joke ? `<p class="joke"><span class="emoji">💬</span> ${esc(joke)}</p>` : ''}
    <div class="foot">${mine.length} open PR${mine.length === 1 ? '' : 's'} of yours · updated ${esc(updated)}</div>
  </section>
</body></html>`;
};
