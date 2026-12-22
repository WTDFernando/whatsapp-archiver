const express = require('express');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const store = require('../messageStore');
const settingsManager = require('../settingsManager');
const config = require('../config');

const VALID_STATUSES = ['Pending', 'Done'];

function periodToRange(period) {
  const today = new Date();
  const toDateStr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const endDate = toDateStr(today);

  if (period === '7d' || period === '30d') {
    const start = new Date(today);
    start.setDate(start.getDate() - (period === '7d' ? 6 : 29));
    return { startDate: toDateStr(start), endDate };
  }
  if (period === 'all') return {};
  // default: today
  return { startDate: endDate, endDate };
}

// Wraps an async route handler so a thrown/rejected error becomes a JSON
// error response instead of crashing the process - a dashboard bug must
// never be able to take down message archiving running in the same process.
function safe(handler) {
  return (req, res) => {
    try {
      const result = handler(req, res);
      if (result && typeof result.catch === 'function') {
        result.catch(err => {
          console.error('[routes/api] handler error:', err.message);
          res.status(500).json({ error: err.message || 'Internal error' });
        });
      }
    } catch (err) {
      console.error('[routes/api] handler error:', err.message);
      res.status(err.statusCode || 500).json({ error: err.message || 'Internal error' });
    }
  };
}

// Opens a file/folder using the OS's default file manager/association. This
// dashboard only ever binds to 127.0.0.1 (see server.js) and is meant to be
// used by the one person sitting at this PC, so shelling out to explorer.exe
// on their own behalf carries no more risk than them double-clicking the
// folder themselves - but paths are always passed as an array arg (no shell
// string interpolation) so this can never become a command-injection vector.
function openInExplorer(targetPath) {
  return new Promise((resolve, reject) => {
    execFile('explorer.exe', [targetPath], err => {
      // explorer.exe frequently reports a non-zero/error exit even when it
      // opened the window just fine - only a genuine spawn failure (e.g.
      // explorer.exe missing) should be treated as an error here.
      if (err && err.code === 'ENOENT') return reject(err);
      resolve();
    });
  });
}

module.exports = function buildApiRouter({ broadcast }) {
  const router = express.Router();

  router.get('/summary', safe((req, res) => {
    const range = periodToRange(req.query.period);
    res.json({ period: req.query.period || 'today', ...store.getSummary(range) });
  }));

  router.get('/messages', safe((req, res) => {
    const { startDate, endDate, name, mediaType, q, type, page, pageSize } = req.query;
    res.json(store.searchMessages({ startDate, endDate, name, mediaType, q, type, page, pageSize }));
  }));

  router.get('/chats', safe((req, res) => {
    res.json(store.getChatList());
  }));

  router.get('/log/daily-summary', safe((req, res) => {
    res.json(store.getDailySummary());
  }));

  router.get('/actions', safe((req, res) => {
    const { name, status } = req.query;
    res.json(store.getActionItemsFiltered({ name, status }));
  }));

  router.patch('/actions/:id', safe((req, res) => {
    const id = parseInt(req.params.id, 10);
    const { status } = req.body || {};
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid action item id' });
    }
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
    }
    const changed = store.setActionItemStatus(id, status);
    if (!changed) {
      return res.status(404).json({ error: 'Action item not found' });
    }
    broadcast('action-updated', { id, status });
    res.json({ id, status });
  }));

  router.get('/settings', safe((req, res) => {
    res.json(settingsManager.getSettings());
  }));

  router.put('/settings', safe((req, res) => {
    const result = settingsManager.updateSettings(req.body || {});
    res.json(result);
  }));

  router.post('/open/:target', safe(async (req, res) => {
    const { target } = req.params;

    if (target === 'downloads') {
      fs.mkdirSync(config.BASE_DIR, { recursive: true });
      await openInExplorer(config.BASE_DIR);
      return res.json({ opened: config.BASE_DIR });
    }

    if (target === 'excel') {
      const exists = fs.existsSync(config.LOG_FILE);
      // If no export has happened yet, open the containing folder instead
      // of a file path that doesn't exist (explorer.exe would just error).
      const openPath = exists ? config.LOG_FILE : path.dirname(config.LOG_FILE);
      fs.mkdirSync(path.dirname(config.LOG_FILE), { recursive: true });
      await openInExplorer(openPath);
      return res.json({ opened: openPath, fileExists: exists });
    }

    res.status(404).json({ error: 'Unknown open target' });
  }));

  router.get('/export/:sheet', safe((req, res) => {
    const { sheet } = req.params;
    if (!['raw', 'summary', 'actions'].includes(sheet)) {
      return res.status(404).json({ error: 'Unknown export sheet' });
    }
    res.download(config.LOG_FILE, 'MessageLog.xlsx');
  }));

  return router;
};
