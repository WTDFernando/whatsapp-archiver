const express = require('express');
const qrState = require('../qrState');

// Connection/QR status snapshot, used on initial page load so a browser tab
// opened (or refreshed) at any point immediately renders the right panel
// without waiting for a WebSocket round-trip.
module.exports = function buildQrRouter() {
  const router = express.Router();

  router.get('/status', (req, res) => {
    try {
      res.json(qrState.getState());
    } catch (err) {
      console.error('[routes/qr] /status failed:', err.message);
      res.status(500).json({ error: 'Failed to read status' });
    }
  });

  return router;
};
