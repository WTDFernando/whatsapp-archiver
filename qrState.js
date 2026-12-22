// Shared in-memory connection/QR state so index.js (writer) and routes/qr.js
// (reader) can both see the latest state without a circular require between
// index.js and the route modules.
let state = {
  status: 'starting', // starting | qr | ready | disconnected
  qrDataUrl: null,
  lastReadyAt: null,
  lastError: null
};

function setState(partial) {
  state = { ...state, ...partial };
}

function getState() {
  return state;
}

module.exports = { setState, getState };
