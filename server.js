const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');

const buildApiRouter = require('./routes/api');
const buildQrRouter = require('./routes/qr');

// Other websites open in the same browser can also reach localhost, so only
// accept requests that come from the dashboard's own page.
function isLocalRequest(req, port) {
  const allowed = [`localhost:${port}`, `127.0.0.1:${port}`];
  const { host, origin } = req.headers;
  return allowed.includes(host) && (!origin || allowed.includes(origin.replace('http://', '')));
}

// Starts the dashboard's HTTP + WebSocket server. Runs in the same process as
// the WhatsApp client (see index.js) so a new message can be broadcast to the
// browser with a plain function call, and so the whole thing lives/dies as
// one unit under the Scheduled Task's restart policy.
function startServer({ port }) {
  const sockets = new Set();

  function broadcast(event, payload) {
    const data = JSON.stringify({ event, payload });
    for (const ws of sockets) {
      try {
        if (ws.readyState === ws.OPEN) ws.send(data);
      } catch (err) {
        // ignore - a dead socket will be cleaned up by its own close/error handler
      }
    }
  }

  const app = express();
  app.use((req, res, next) => {
    if (isLocalRequest(req, port)) return next();
    res.status(403).json({ error: 'Forbidden' });
  });
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));
  app.use('/api', buildQrRouter());
  app.use('/api', buildApiRouter({ broadcast }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, verifyClient: ({ req }) => isLocalRequest(req, port) });

  wss.on('connection', ws => {
    sockets.add(ws);
    ws.on('close', () => sockets.delete(ws));
    ws.on('error', () => sockets.delete(ws));
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`[dashboard] Listening on http://localhost:${port}`);
  });

  server.on('error', err => {
    console.error('[dashboard] HTTP server error:', err.message);
  });

  function close() {
    return new Promise(resolve => {
      for (const ws of sockets) ws.terminate();
      server.close(() => resolve());
    });
  }

  return { broadcast, close };
}

module.exports = { startServer };
