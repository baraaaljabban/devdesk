(() => {
  const STORE_KEY = 'devdesk.claude.session';
  const BIG_SESSION_KB = 3000;
  const SUGGESTIONS = ['اشرحلي regex', 'Write a commit message for my last change', 'ترجملي جملة للإنجليزي', 'Tip of the day for Flutter'];

  const card = $('claudeCard');
  const chat = $('clChat');
  const history = $('clHistory');
  const banner = $('clBanner');
  const form = $('clForm');
  const input = $('clInput');
  const sendBtn = $('clSend');

  const jump = document.createElement('button');
  jump.className = 'cl-jump';
  jump.type = 'button';
  jump.textContent = '↓';
  jump.title = 'Jump to the latest message';
  jump.hidden = true;
  card.appendChild(jump);

  const chatScroll = smoothScroll(chat);
  smoothScroll(history);

  let session = null;
  let messages = [];
  let busy = false;
  let controller = null;
  let liveBubble = null;

  function storeSession(id) {
    try { if (id) localStorage.setItem(STORE_KEY, id); else localStorage.removeItem(STORE_KEY); } catch {}
  }

  function inline(text) {
    return text
      .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`)
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,!?]|$)/g, '$1<i>$2</i>')
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (_, t, u) => `<span class="lnk" data-open="${attr({ kind: 'url', url: u.replace(/&amp;/g, '&') })}">${t}</span>`);
  }

  function block(lines) {
    const out = [];
    let list = null;
    const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const raw of lines) {
      const line = raw.trimEnd();
      let m;
      if (!line.trim()) { closeList(); continue; }
      if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
        if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
        out.push(`<li dir="auto">${inline(m[1])}</li>`);
      } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
        if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; }
        out.push(`<li dir="auto">${inline(m[1])}</li>`);
      } else if ((m = line.match(/^#{1,4}\s+(.*)$/))) {
        closeList();
        out.push(`<p class="h" dir="auto">${inline(m[1])}</p>`);
      } else if ((m = line.match(/^&gt;\s?(.*)$/))) {
        closeList();
        out.push(`<blockquote dir="auto">${inline(m[1])}</blockquote>`);
      } else {
        closeList();
        const prev = out[out.length - 1];
        if (prev && prev.startsWith('<p dir="auto">') && !prev.endsWith('</p>')) out[out.length - 1] = `${prev}<br>${inline(line)}`;
        else out.push(`<p dir="auto">${inline(line)}`);
      }
    }
    closeList();
    return out.map((s) => (s.startsWith('<p dir="auto">') && !s.endsWith('</p>') ? `${s}</p>` : s)).join('');
  }

  function markdown(src) {
    const parts = esc(src).split(/```[a-zA-Z0-9_+-]*\n?/);
    return parts.map((part, i) => (i % 2 === 1
      ? `<pre><code>${part.replace(/\n$/, '')}</code></pre>`
      : block(part.split('\n')))).join('');
  }

  function bubbleBody(m) {
    if (m.pending && !m.text) return '<span class="typing"><span></span><span></span><span></span></span>';
    const steps = m.steps && m.steps.length
      ? `<button type="button" class="steps-toggle" data-steps>▸ ${m.steps.length} earlier update${m.steps.length > 1 ? 's' : ''}</button><div class="steps" hidden>${m.steps.map((s) => `<div class="step">${markdown(s)}</div>`).join('')}</div>`
      : '';
    return steps + markdown(m.text || '');
  }

  function bubble(m) {
    return `<div class="msg ${m.role}${m.error ? ' error' : ''}" dir="auto">${bubbleBody(m)}</div>`;
  }

  function stickIfNear(force) {
    if (force || chatScroll.distanceFromBottom() < 90) chatScroll.toBottom(!force);
  }

  function renderChat({ toBottom = false } = {}) {
    liveBubble = null;
    if (!messages.length) {
      chat.innerHTML = `<div class="cl-empty"><div>أهلين 👋 اكتب سؤالك تحت أو جرّب:</div><div class="cl-sugs">${SUGGESTIONS.map((s) => `<button type="button" class="cl-sug" data-sug="${esc(s)}" dir="auto">${esc(s)}</button>`).join('')}</div></div>`;
      jump.hidden = true;
      return;
    }
    const wasNear = chatScroll.distanceFromBottom() < 90;
    chat.innerHTML = messages.map(bubble).join('');
    if (toBottom) chatScroll.toBottom(false);
    else if (wasNear) chatScroll.toBottom(true);
  }

  function updateLive(m) {
    if (!liveBubble || !liveBubble.isConnected) {
      renderChat();
      liveBubble = chat.lastElementChild;
    }
    liveBubble.className = `msg ${m.role}${m.error ? ' error' : ''}`;
    liveBubble.innerHTML = bubbleBody(m);
    stickIfNear(false);
  }

  chat.__onScroll = (fromBottom) => { jump.hidden = !messages.length || fromBottom < 120 || !history.hidden; };
  jump.addEventListener('click', () => chatScroll.toBottom(true));

  function setBanner() {
    if (!session || session.widget) { banner.hidden = true; return; }
    const big = session.sizeKb > BIG_SESSION_KB ? ' · big session, the first reply is slower' : '';
    const text = session.owned
      ? `↪ your copy of a ${esc(session.project)} session${big}`
      : `👀 ${esc(session.project)} session · replying continues a copy here, the original stays untouched${big}`;
    banner.innerHTML = `<span>${text}</span><span class="go" data-open="${attr({ kind: 'claude-resume', id: session.id })}" data-label="resume in terminal">Terminal ↗</span>`;
    banner.hidden = false;
  }

  function showHistory(on) {
    history.hidden = !on;
    chat.hidden = on;
    jump.hidden = true;
    $('clHistoryBtn').classList.toggle('on', on);
    if (on) loadHistory();
    else chat.__onScroll(chatScroll.distanceFromBottom());
  }

  async function loadHistory() {
    if (!history.children.length) history.innerHTML = '<div class="cl-empty">…</div>';
    try {
      const list = await (await fetch('/api/claude/sessions', { cache: 'no-store' })).json();
      history.innerHTML = list.length ? list.map((s) => `<div class="hist${session && s.id === session.id ? ' current' : ''}" data-session="${esc(s.id)}">
          <span class="dot ${s.widget ? '' : s.owned ? 'fork' : 'term'}"></span>
          <span class="pr-text"><span class="t" dir="auto">${esc(s.title)}</span><span class="sub">${s.owned && !s.widget ? '↪ ' : ''}${esc(s.project)}${s.branch ? ` · ${esc(s.branch)}` : ''}${s.sizeKb > BIG_SESSION_KB ? ' · big' : ''}</span></span>
          <span class="meta">${ago(s.updatedAt)}</span></div>`).join('') : '<div class="cl-empty">No sessions yet</div>';
    } catch {
      history.innerHTML = '<div class="cl-empty">Could not read sessions</div>';
    }
  }

  async function openSession(id, { quiet = false } = {}) {
    if (busy && controller) controller.abort();
    try {
      const r = await fetch(`/api/claude/messages?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (!r.ok) throw new Error();
      const d = await r.json();
      session = d.session;
      messages = d.messages;
      storeSession(session.id);
      setBanner();
      showHistory(false);
      renderChat({ toBottom: true });
    } catch {
      if (quiet) { storeSession(null); session = null; messages = []; setBanner(); renderChat(); }
      else showToast('could not open that session');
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

  function setBusy(on) {
    busy = on;
    sendBtn.textContent = on ? '■' : '➤';
    sendBtn.title = on ? 'Stop' : 'Send';
    card.classList.toggle('busy', on);
  }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    showHistory(false);
    setBusy(true);
    input.value = '';
    messages.push({ role: 'user', text });
    const reply = { role: 'assistant', text: '', pending: true };
    messages.push(reply);
    renderChat({ toBottom: true });
    liveBubble = chat.lastElementChild;

    controller = new AbortController();
    try {
      const r = await fetch('/api/claude/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-DevDesk': '1' },
        body: JSON.stringify({ message: text, sessionId: session ? session.id : null }),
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
          let ev;
          try { ev = JSON.parse(line); } catch { continue; }
          if (ev.type === 'session') {
            session = session
              ? { ...session, id: ev.id, owned: true }
              : { id: ev.id, widget: true, owned: true, project: 'Desktop chat', title: text };
            storeSession(ev.id);
            setBanner();
          } else if (ev.type === 'delta') {
            reply.text += ev.text;
            reply.pending = false;
            updateLive(reply);
          } else if (ev.type === 'done') {
            if (ev.error && !reply.text) { reply.text = `⚠️ ${ev.error}`; reply.error = true; }
            else if (ev.text && !reply.text) reply.text = ev.text;
          }
        }
      }
      if (!reply.text) { reply.text = '⚠️ no reply came back, try again'; reply.error = true; }
    } catch (e) {
      if (e.name === 'AbortError') reply.text = reply.text ? `${reply.text} …` : '⏹ stopped';
      else { reply.text = `⚠️ ${e.message || 'chat failed'}`; reply.error = true; }
    } finally {
      reply.pending = false;
      controller = null;
      setBusy(false);
      updateLive(reply);
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy) { if (controller) controller.abort(); return; }
    send(input.value);
  });
  $('clNewBtn').addEventListener('click', newChat);
  $('clHistoryBtn').addEventListener('click', () => showHistory(history.hidden));
  chat.addEventListener('click', (e) => {
    const s = e.target.closest('[data-sug]');
    if (s) { send(s.dataset.sug); return; }
    const t = e.target.closest('[data-steps]');
    if (t) {
      const box = t.nextElementSibling;
      box.hidden = !box.hidden;
      t.textContent = t.textContent.replace(/^[▸▾]/, box.hidden ? '▸' : '▾');
    }
  });
  history.addEventListener('click', (e) => {
    const h = e.target.closest('[data-session]');
    if (h) openSession(h.dataset.session);
  });
  input.addEventListener('mousedown', (e) => e.stopPropagation());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { input.value = ''; input.blur(); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); (history.hidden ? chatScroll : history.__smooth).page(e.key === 'PageUp' ? -1 : 1); }
  });

  let lastKeydown = { key: '', at: -1000 };
  input.addEventListener('keydown', (e) => {
    const now = performance.now();
    if (e.key === lastKeydown.key && now - lastKeydown.at < 20) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    lastKeydown = { key: e.key, at: now };
  }, true);

  let saved = null;
  try { saved = localStorage.getItem(STORE_KEY); } catch {}
  if (saved) openSession(saved, { quiet: true }); else renderChat();
})();
