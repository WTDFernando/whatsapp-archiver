(function () {
  'use strict';

  const panels = ['starting', 'qr', 'disconnected', 'dashboard', 'search', 'actions', 'settings'];
  const nav = document.getElementById('nav');

  function showPanel(name) {
    panels.forEach(p => {
      const el = document.getElementById('panel-' + p);
      // Use the native `hidden` attribute rather than a CSS class - it's
      // enforced by the browser itself ([hidden]{display:none!important} is
      // inlined in index.html), so panel switching can never be broken by a
      // stylesheet failing to load or apply.
      if (el) el.hidden = p !== name;
    });
    const isAppPanel = ['dashboard', 'search', 'actions', 'settings'].includes(name);
    nav.hidden = !isAppPanel;
    if (isAppPanel) {
      document.querySelectorAll('#nav button').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.panel === name);
      });
    }
  }

  function applyStatus(status) {
    if (status.status === 'qr' && status.qrDataUrl) {
      document.getElementById('qr-img').src = status.qrDataUrl;
      showPanel('qr');
    } else if (status.status === 'ready') {
      showPanel('dashboard');
      loadDashboard();
      loadChatOptions();
    } else if (status.status === 'disconnected') {
      showPanel('disconnected');
    } else {
      showPanel('starting');
    }
  }

  nav.addEventListener('click', e => {
    const btn = e.target.closest('button[data-panel]');
    if (!btn) return;
    showPanel(btn.dataset.panel);
    if (btn.dataset.panel === 'dashboard') loadDashboard();
    if (btn.dataset.panel === 'search') runSearch(1);
    if (btn.dataset.panel === 'actions') loadActions();
  });

  // ---- Dashboard ----
  async function loadDashboard() {
    const period = document.getElementById('period-select').value;
    const res = await fetch('/api/summary?period=' + encodeURIComponent(period));
    const data = await res.json();
    document.getElementById('tile-messages').textContent = data.totalMessages;
    document.getElementById('tile-chats').textContent = data.totalChats;
    document.getElementById('tile-media').textContent = data.totalMedia;

    const body = document.getElementById('by-chat-body');
    body.innerHTML = '';
    (data.byChat || []).forEach(row => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${escapeHtml(row.name)}</td><td><span class="badge ${row.type.toLowerCase()}">${row.type}</span></td><td>${row.messageCount}</td><td>${row.mediaCount}</td>`;
      body.appendChild(tr);
    });
  }
  document.getElementById('period-select').addEventListener('change', loadDashboard);

  function prependLiveFeed(msg) {
    const feed = document.getElementById('live-feed');
    const li = document.createElement('li');
    const mediaTag = msg.mediaType ? ` [${msg.mediaType}]` : '';
    const actionTag = msg.isActionItem ? ' <b>(action item)</b>' : '';
    li.innerHTML = `<b>${escapeHtml(msg.name)}</b> (${msg.type}) ${msg.time}${mediaTag}${actionTag}<br><span class="muted">${escapeHtml((msg.text || '').slice(0, 140))}</span>`;
    feed.insertBefore(li, feed.firstChild);
    while (feed.children.length > 20) feed.removeChild(feed.lastChild);
  }

  // ---- Search ----
  let searchPage = 1;
  async function loadChatOptions() {
    const res = await fetch('/api/chats');
    const chats = await res.json();
    ['f-name', 'a-name'].forEach(id => {
      const sel = document.getElementById(id);
      const current = sel.value;
      sel.innerHTML = '<option value="">All groups</option>';
      chats.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c.name;
        opt.textContent = `${c.name} (${c.messageCount})`;
        sel.appendChild(opt);
      });
      sel.value = current;
    });
  }

  async function runSearch(page) {
    searchPage = page || 1;
    const params = new URLSearchParams({
      page: searchPage,
      pageSize: 50,
      startDate: document.getElementById('f-start').value,
      endDate: document.getElementById('f-end').value,
      name: document.getElementById('f-name').value,
      mediaType: document.getElementById('f-mediaType').value,
      q: document.getElementById('f-q').value
    });
    const res = await fetch('/api/messages?' + params.toString());
    const data = await res.json();
    const body = document.getElementById('search-body');
    body.innerHTML = '';
    data.rows.forEach(m => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${m.date}</td><td>${m.time}</td><td>${escapeHtml(m.name)}</td><td>${m.type}</td><td>${escapeHtml((m.text || '').slice(0, 140))}</td><td>${m.media_type || ''}</td>`;
      body.appendChild(tr);
    });
    const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
    document.getElementById('page-info').textContent = `Page ${data.page} of ${totalPages} (${data.total} results)`;
    document.getElementById('prev-page').disabled = data.page <= 1;
    document.getElementById('next-page').disabled = data.page >= totalPages;
  }
  document.getElementById('search-btn').addEventListener('click', () => runSearch(1));
  document.getElementById('prev-page').addEventListener('click', () => runSearch(searchPage - 1));
  document.getElementById('next-page').addEventListener('click', () => runSearch(searchPage + 1));

  // ---- Action Items ----
  async function loadActions() {
    const params = new URLSearchParams({
      name: document.getElementById('a-name').value,
      status: document.getElementById('a-status').value
    });
    const res = await fetch('/api/actions?' + params.toString());
    const rows = await res.json();
    const body = document.getElementById('actions-body');
    body.innerHTML = '';
    rows.forEach(a => {
      const tr = document.createElement('tr');
      const isDone = a.status === 'Done';
      tr.innerHTML = `<td>${a.date}</td><td>${escapeHtml(a.name)}</td><td>${escapeHtml(a.text || '')}</td><td></td>`;
      const statusCell = tr.lastElementChild;
      const pill = document.createElement('button');
      pill.className = 'status-pill ' + (isDone ? 'done' : 'pending');
      pill.textContent = isDone ? 'Done' : 'Pending';
      pill.addEventListener('click', async () => {
        const newStatus = isDone ? 'Pending' : 'Done';
        const r = await fetch(`/api/actions/${a.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: newStatus })
        });
        if (r.ok) loadActions();
      });
      statusCell.appendChild(pill);
      body.appendChild(tr);
    });
  }
  document.getElementById('a-name').addEventListener('change', loadActions);
  document.getElementById('a-status').addEventListener('change', loadActions);

  // ---- Open Downloads / Excel on the local machine ----
  async function openOnSystem(target, triggerBtn) {
    const originalText = triggerBtn.textContent;
    triggerBtn.disabled = true;
    triggerBtn.textContent = 'Opening...';
    try {
      const res = await fetch(`/api/open/${target}`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert('Could not open: ' + (err.error || 'unknown error'));
      }
    } catch (err) {
      alert('Could not open: ' + err.message);
    } finally {
      triggerBtn.disabled = false;
      triggerBtn.textContent = originalText;
    }
  }
  ['open-downloads-btn', 'open-downloads-btn-settings'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', () => openOnSystem('downloads', btn));
  });
  ['open-excel-btn', 'open-excel-btn-settings'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', () => openOnSystem('excel', btn));
  });

  // ---- Settings ----
  async function loadSettings() {
    const res = await fetch('/api/settings');
    const settings = await res.json();
    document.getElementById('s-base-dir').value = settings.BASE_DIR || '';
    document.getElementById('s-log-file').value = settings.LOG_FILE || '';
    document.getElementById('s-port').value = settings.DASHBOARD_PORT || '';
  }
  document.getElementById('settings-form').addEventListener('submit', async e => {
    e.preventDefault();
    const body = {
      BASE_DIR: document.getElementById('s-base-dir').value,
      LOG_FILE: document.getElementById('s-log-file').value,
      DASHBOARD_PORT: parseInt(document.getElementById('s-port').value, 10)
    };
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const banner = document.getElementById('settings-banner');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      banner.innerHTML = `<div class="banner warn">Failed to save: ${escapeHtml(err.error || 'unknown error')}</div>`;
      return;
    }
    const result = await res.json();
    // The server may normalize a bare folder path into "<folder>\MessageLog.xlsx" -
    // reflect that back so the field doesn't look unchanged/ignored.
    if (result.settings) {
      document.getElementById('s-base-dir').value = result.settings.BASE_DIR || '';
      document.getElementById('s-log-file').value = result.settings.LOG_FILE || '';
      document.getElementById('s-port').value = result.settings.DASHBOARD_PORT || '';
    }
    if (result.restartRequired && result.restartRequired.length) {
      banner.innerHTML = `<div class="banner warn">Saved. Restart the app for these to take effect: ${result.restartRequired.join(', ')}</div>`;
    } else {
      banner.innerHTML = `<div class="banner info">Settings saved.</div>`;
    }
  });

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function refreshStatus() {
    fetch('/api/status').then(r => r.json()).then(applyStatus).catch(() => {});
  }

  // ---- WebSocket (live updates + reconnect) ----
  let ws;
  function connectWs() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host);
    // Re-sync with the server's actual current status whenever the socket
    // (re)connects - a tab whose last-known state came from a transient
    // broadcast (e.g. a brief disconnect) must not stay frozen on it forever
    // once the connection is back.
    ws.onopen = refreshStatus;
    ws.onmessage = evt => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch (err) { return; }
      if (msg.event === 'status') applyStatus(msg.payload);
      if (msg.event === 'qr') applyStatus({ status: 'qr', qrDataUrl: msg.payload.qrDataUrl });
      if (msg.event === 'message') {
        prependLiveFeed(msg.payload);
        loadDashboard();
      }
      if (msg.event === 'action-updated') {
        const actionsVisible = document.getElementById('panel-actions').classList.contains('visible');
        if (actionsVisible) loadActions();
      }
    };
    ws.onclose = () => setTimeout(connectWs, 3000);
    ws.onerror = () => ws.close();
  }

  // ---- Initial load ----
  refreshStatus();
  loadSettings();
  connectWs();
})();
