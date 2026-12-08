(() => {
  const box = $('perfMode');
  const btns = [...box.querySelectorAll('button')];
  const label = { silent: 'Silent', performance: 'Performance', turbo: 'Turbo' };
  let mode = null;
  let pending = null;

  function render() {
    btns.forEach((b) => {
      b.classList.toggle('on', b.dataset.mode === (pending || mode));
      b.classList.toggle('busy', b.dataset.mode === pending);
    });
  }

  async function refresh() {
    if (pending) return;
    try {
      const s = await (await fetch('/api/perf', { cache: 'no-store' })).json();
      box.hidden = !s.available;
      mode = s.mode;
      render();
    } catch {}
  }

  btns.forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (pending) return;
    pending = b.dataset.mode;
    render();
    try {
      const r = await (await fetch('/api/perf', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-DevDesk': '1' }, body: JSON.stringify({ mode: pending }) })).json();
      if (r.ok) { mode = r.mode || pending; showToast(`${label[pending]} mode`); } else showToast(r.error || 'could not switch mode');
    } catch {
      showToast('dashboard server is offline');
    }
    pending = null;
    render();
  }));

  refresh();
  setInterval(refresh, 20_000);
})();
