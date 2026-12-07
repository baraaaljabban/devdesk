(() => {
  const STORE_KEY = 'devdesk.claude.session';
  const SUGGESTIONS = ['اشرحلي regex', 'Write a commit message for my last change', 'ترجملي جملة للإنجليزي', 'Tip of the day for Flutter'];

  const chat = $('clChat');
  const history = $('clHistory');
  const banner = $('clBanner');
  const form = $('clForm');
  const input = $('clInput');
  const sendBtn = $('clSend');

  let session = null;
  let messages = [];
  let busy = false;
  let controller = null;

  function storeSession(id) {
    try { if (id) localStorage.setItem(STORE_KEY, id); else localStorage.removeItem(STORE_KEY); } catch {}
  }

  function inline(text) {
    return text
      .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (_, t, u) => `<span class="lnk" data-open="${attr({ kind: 'url', url: u.replace(/&amp;/g, '&') })}">${t}</span>`);
  }

  function markdown(src) {
    const parts = esc(src).split(/```[a-zA-Z0-9_-]*\n?/);
    return parts.map((part, i) => {
      if (i % 2 === 1) return `<pre><code>${part.replace(/\n$/, '')}</code></pre>`;
      return part.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
        .map((p) => `<p dir="auto">${inline(p).replace(/\n/g, '<br>')}</p>`).join('');
    }).join('');
  }

  function bubble(m) {
    const cls = `msg ${m.role}${m.error ? ' error' : ''}`;
    const body = m.pending && !m.text ? '<span class="typing"><span></span><span></span><span></span></span>' : markdown(m.text || '');
    return `<div class="${cls}" dir="auto">${body}</div>`;
  }

  function renderChat() {
    if (!messages.length) {
      chat.innerHTML = `<div class="cl-empty"><div>أهلين 👋 اكتب سؤالك تحت أو جرّب:</div><div class="cl-sugs">${SUGGESTIONS.map((s) => `<button class="cl-sug" data-sug="${esc(s)}" dir="auto">${esc(s)}</button>`).join('')}</div></div>`;
      return;
    }
    const nearBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60;
    chat.innerHTML = messages.map(bubble).join('');
    if (nearBottom || busy) chat.scrollTop = chat.scrollHeight;
  }

  function setBanner() {
    if (session && !session.widget) {
      banner.innerHTML = `<span>👀 ${esc(session.project)} session — read-only here, a new message starts a fresh chat</span><span class="go" data-open="${attr({ kind: 'claude-resume', id: session.id })}" data-label="resume in terminal">Continue in terminal ↗</span>`;
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  function showHistory(on) {
    history.hidden = !on;
    chat.hidden = on;
    $('clHistoryBtn').classList.toggle('on', on);
    if (on) loadHistory();
  }

  async function loadHistory() {
    history.innerHTML = '<div class="cl-empty">…</div>';
    try {
      const list = await (await fetch('/api/claude/sessions', { cache: 'no-store' })).json();
      history.innerHTML = list.length ? list.map((s) => `<div class="hist" data-session="${esc(s.id)}">
          <span class="dot ${s.widget ? '' : 'term'}"></span>
          <span class="pr-text"><span class="t" dir="auto">${esc(s.title)}</span><span class="sub">${esc(s.project)}${s.branch ? ` · ${esc(s.branch)}` : ''}</span></span>
          <span class="meta">${ago(s.updatedAt)}</span></div>`).join('') : '<div class="cl-empty">No sessions yet</div>';
    } catch {
      history.innerHTML = '<div class="cl-empty">Could not read sessions</div>';
    }
  }

  async function openSession(id) {
    try {
      const r = await fetch(`/api/claude/messages?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (!r.ok) throw new Error();
      const d = await r.json();
      session = d.session;
      messages = d.messages;
      storeSession(session.widget ? session.id : null);
      setBanner();
      showHistory(false);
      renderChat();
      chat.scrollTop = chat.scrollHeight;
    } catch {
      showToast('could not open that session');
    }
  }

  function newChat() {
    if (controller) controller.abort();
    session = null;
    messages = [];
    storeSession(null);
    setBanner();
    showHistory(false);
    renderChat();
    input.focus();
  }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    if (session && !session.widget) { session = null; messages = []; setBanner(); }
    showHistory(false);
    busy = true;
    sendBtn.disabled = true;
    input.value = '';
    messages.push({ role: 'user', text });
    const reply = { role: 'assistant', text: '', pending: true };
    messages.push(reply);
    renderChat();

    controller = new AbortController();
    try {
      const r = await fetch('/api/claude/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-DevDesk': '1' },
        body: JSON.stringify({ message: text, sessionId: session && session.widget ? session.id : null }),
        signal: controller.signal,
      });
      if (!r.ok || !r.body) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${r.status}`);
      }
      const reader = r.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === 'session') {
            session = { id: ev.id, widget: true, project: 'Desktop chat', title: text };
            storeSession(ev.id);
          } else if (ev.type === 'delta') {
            reply.text += ev.text;
            renderChat();
          } else if (ev.type === 'done') {
            if (ev.error) { reply.text = reply.text || `⚠️ ${ev.error}`; reply.error = !reply.text || reply.text.startsWith('⚠️'); }
            else if (ev.text && !reply.text) reply.text = ev.text;
          }
        }
      }
    } catch (e) {
      if (e.name !== 'AbortError') { reply.text = `⚠️ ${e.message || 'chat failed'}`; reply.error = true; }
    } finally {
      reply.pending = false;
      busy = false;
      sendBtn.disabled = false;
      controller = null;
      renderChat();
    }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });
  $('clNewBtn').addEventListener('click', newChat);
  $('clHistoryBtn').addEventListener('click', () => showHistory(history.hidden));
  chat.addEventListener('click', (e) => {
    const s = e.target.closest('[data-sug]');
    if (s) send(s.dataset.sug);
  });
  history.addEventListener('click', (e) => {
    const h = e.target.closest('[data-session]');
    if (h) openSession(h.dataset.session);
  });
  input.addEventListener('mousedown', (e) => e.stopPropagation());

  let pendingKeys = 0;
  let sawKeydown = false;
  let lastEdit = { type: '', data: '', at: 0 };
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') {
      sawKeydown = true;
      pendingKeys = Math.min(pendingKeys + 1, 3);
    }
  });
  input.addEventListener('beforeinput', (e) => {
    const t = e.inputType;
    const keyDriven = t === 'insertText' || t === 'deleteContentBackward' || t === 'deleteContentForward';
    if (!keyDriven) return;
    const now = performance.now();
    const dup = !sawKeydown && t === lastEdit.type && (e.data || '') === lastEdit.data && now - lastEdit.at < 25;
    if (dup || (sawKeydown && pendingKeys === 0)) { e.preventDefault(); return; }
    pendingKeys = Math.max(0, pendingKeys - 1);
    lastEdit = { type: t, data: e.data || '', at: now };
  });
  form.addEventListener('submit', () => { pendingKeys = 0; }, true);

  if (typeof enableDragScroll === 'function') { enableDragScroll(chat); enableDragScroll(history); }

  let saved = null;
  try { saved = localStorage.getItem(STORE_KEY); } catch {}
  if (saved) openSession(saved).catch(() => {}); else renderChat();
})();
