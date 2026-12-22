const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const cron = require('node-cron');
const fs = require('fs');
const path = require('path');

const config = require('./config');
const store = require('./messageStore');
const { exportToExcel } = require('./excelExporter');
const { isClientGroup } = require('./clientGroups');
const { createNotifier } = require('./groupNotifier');
const { findMissedMessages } = require('./catchUp');
const { saveMedia, getDateFolder } = require('./mediaHandler');
const { isActionItem } = require('./actionDetector');
const QRCode = require('qrcode');
const { startServer } = require('./server');
const settingsManager = require('./settingsManager');
const qrState = require('./qrState');

const settings = settingsManager.loadSettings();
const dashboard = startServer({ port: settings.DASHBOARD_PORT || 3939 });

const SESSION_DIR = path.join(__dirname, '.wwebjs_auth');
const seenUnsupportedChatTypes = new Set();

// Classify the chat directly from its JID suffix instead of relying on the
// (currently unreliable, post WhatsApp-Web-update) getChat() Store lookup.
// @g.us = group, @newsletter = channel, @c.us / @lid = individual contact.
function classifyJid(jid) {
  if (!jid) return 'unknown';
  if (jid.endsWith('@g.us')) return 'group';
  if (jid.endsWith('@newsletter')) return 'channel';
  if (jid.endsWith('@c.us') || jid.endsWith('@lid')) return 'individual';
  return 'unknown';
}

function numberFromJid(jid) {
  return (jid || 'Unknown').split('@')[0];
}

// Best-effort enrichment; never blocks archiving if it fails.
// WhatsApp Web's local chat/contact cache can lag a moment behind the
// 'message' event, so retry a couple of times with a short delay before
// giving up and using the JID-derived fallback name.
async function tryGetGroupName(msg, fallback) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const chat = await msg.getChat();
      if (chat && chat.name) return chat.name;
    } catch (err) {
      // ignore - retry or fall back below
    }
    if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 800));
  }
  return fallback;
}

// The only place this program sends anything. sendSeen: false keeps the group
// unread on the phone.
const notifier = createNotifier((chatId, text) => client.sendMessage(chatId, text, { sendSeen: false }));

async function handleIncomingMessage(msg) {
  try {
    if (msg.fromMe) return; // never process our own outgoing messages

    const chatId = msg.from; // for incoming messages, msg.from is always the chat JID
    const chatKind = classifyJid(chatId);

    if (chatKind === 'channel') {
      if (!seenUnsupportedChatTypes.has(chatId)) {
        seenUnsupportedChatTypes.add(chatId);
        console.warn(`[archiver] Skipping unsupported chat type (channel): ${chatId}`);
      }
      return;
    }

    if (chatKind === 'unknown') {
      console.warn(`[archiver] Skipping message with unrecognized chat id format: ${chatId}`);
      return;
    }

    if (chatKind !== 'group') return; // private chats are never processed

    const identity = await tryGetGroupName(msg, null);
    if (!identity) {
      console.warn(`[archiver] Skipping a message: could not read the name of group ${numberFromJid(chatId)}`);
      return;
    }
    if (!isClientGroup(identity)) return; // not a client group - leave it alone

    await processClientMessage(msg, chatId, identity);
  } catch (err) {
    console.error('[archiver] Error handling message:', err.message || err);
  }
}

// Messages being handled right now, so one that arrives while catching up is
// not handled twice.
const inProgress = new Set();

async function processClientMessage(msg, chatId, identity) {
  const messageId = msg.id.id;
  if (msg.type === 'sticker' || inProgress.has(messageId) || store.hasMessage(messageId)) return;
  inProgress.add(messageId);
  try {
    const sentAt = msg.timestamp ? new Date(msg.timestamp * 1000) : new Date();
    const dateFolder = getDateFolder(sentAt);

    // Photos sent together as an album arrive as type 'unknown' without hasMedia.
    let mediaResult = null;
    let downloadFailed = false;
    if (msg.hasMedia || msg.type === 'unknown') {
      notifier.begin(chatId, identity);
      try {
        mediaResult = await saveMedia(msg, { identity, sentAt });
      } catch (err) {
        downloadFailed = true;
        console.error(`[archiver] Could not save a file from ${identity}:`, err.message);
      } finally {
        notifier.end(chatId, mediaResult && mediaResult.mediaType, sentAt);
      }
    }

    const text = [msg.body, downloadFailed && '[A file could not be saved - check WhatsApp]'].filter(Boolean).join(' ');
    if (!text && !mediaResult) return; // WhatsApp system notice, nothing to record
    const flaggedAsAction = isActionItem(msg.body);

    const time = sentAt.toLocaleTimeString();
    const type = 'Group';
    const mediaType = mediaResult ? mediaResult.mediaType : '';

    store.insertMessage({
      date: dateFolder,
      time,
      type,
      name: identity,
      text,
      mediaType,
      fileName: mediaResult ? mediaResult.savedFileName : '',
      isActionItem: flaggedAsAction,
      messageId,
      failed: downloadFailed
    });

    dashboard.broadcast('message', {
      date: dateFolder,
      time,
      type,
      name: identity,
      text,
      mediaType,
      isActionItem: flaggedAsAction
    });
  } finally {
    inProgress.delete(messageId);
  }
}

// Saves files sent to client groups while the program was off or disconnected.
let catchingUp = false;
async function catchUp(readyClient) {
  if (catchingUp) return;
  catchingUp = true;
  try {
    await new Promise(resolve => setTimeout(resolve, 15000)); // let WhatsApp finish syncing
    const since = Math.max(store.getCatchUpFrom(), Date.now() - config.CATCH_UP_DAYS * 24 * 60 * 60 * 1000);
    const missed = await findMissedMessages(readyClient, since);
    for (const { msg, chatId, groupName } of missed) {
      await processClientMessage(msg, chatId, groupName);
    }
    console.log(`[archiver] Checked client groups for missed files (${missed.length} messages looked at).`);
  } catch (err) {
    console.error('[archiver] Could not check for missed files:', err.message);
  } finally {
    catchingUp = false;
  }
}

let client = null;
let reinitTimer = null;
let reconnectDelayMs = 3000;
const MAX_RECONNECT_DELAY_MS = 60000;
let clearSessionOnReinit = false;

// Builds a fresh Client and wires up all its event handlers. Called once at
// startup and again every time the WhatsApp session needs to be
// re-established (disconnect, logout, auth failure) - the dashboard's HTTP
// server is created once in its own right (see startServer() above) and is
// never restarted here, so losing the WhatsApp connection no longer takes
// the whole dashboard down with it.
function createClient() {
  const newClient = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    }
  });

  newClient.on('qr', async qr => {
    console.log(`Scan this QR code with WhatsApp (Linked Devices > Link a Device), or open http://localhost:${settings.DASHBOARD_PORT || 3939} in your browser:`);
    qrcode.generate(qr, { small: true });
    try {
      const qrDataUrl = await QRCode.toDataURL(qr);
      qrState.setState({ status: 'qr', qrDataUrl, lastError: null });
      dashboard.broadcast('qr', { qrDataUrl });
    } catch (err) {
      console.warn('[archiver] Failed to render QR for dashboard:', err.message);
    }
  });

  newClient.on('ready', () => {
    console.log('[archiver] WhatsApp client ready.');
    reconnectDelayMs = 3000; // connection is healthy again - reset backoff
    qrState.setState({ status: 'ready', qrDataUrl: null, lastReadyAt: Date.now(), lastError: null });
    dashboard.broadcast('status', qrState.getState());
    catchUp(newClient);
  });

  newClient.on('auth_failure', msg => {
    console.error('[archiver] Auth failure:', msg);
    scheduleReinit({ reason: msg, clearSession: true });
  });

  newClient.on('disconnected', reason => {
    console.error('[archiver] Disconnected:', reason);
    // A 'LOGOUT' reason means the device was unlinked from the phone (or the
    // session was otherwise invalidated) - the saved session can never be
    // reused, so it must be cleared or every reconnect attempt would just
    // fail again with the same stale credentials. Other disconnect reasons
    // (e.g. a transient network drop) may still recover with the same
    // session, so it's left alone for those.
    scheduleReinit({ reason, clearSession: reason === 'LOGOUT' });
  });

  newClient.on('message', handleIncomingMessage);

  return newClient;
}

// whatsapp-web.js does not reliably support re-initializing the SAME Client
// instance in place after a disconnect, so a disconnect/auth-failure tears
// down the old client and builds a brand new one instead - all in-process,
// so the dashboard (and its HTTP/WebSocket server) never goes down along
// with it. Retries with exponential backoff (capped) rather than giving up,
// since relying on an external process manager to restart the whole app has
// proven unreliable in practice for this exact scenario.
function scheduleReinit({ reason, clearSession }) {
  // Remembered even if a reinit is already pending, so a logout that follows
  // another error still clears the session.
  if (clearSession) clearSessionOnReinit = true;
  if (reinitTimer) return; // a reinit is already pending
  qrState.setState({ status: 'disconnected', lastError: reason });
  dashboard.broadcast('status', qrState.getState());

  const delay = reconnectDelayMs;
  reconnectDelayMs = Math.min(reconnectDelayMs * 2, MAX_RECONNECT_DELAY_MS);

  reinitTimer = setTimeout(async () => {
    reinitTimer = null;
    try {
      await client.destroy();
    } catch (err) {
      console.warn('[archiver] Error destroying previous client (continuing anyway):', err.message);
    }

    // whatsapp-web.js's destroy() only closes the browser if it still
    // reports isConnected() - but that's exactly false in the crash cases
    // that land here (Puppeteer/CDP errors mean the browser already
    // disconnected), so destroy() silently does nothing and the old Chrome
    // process keeps running, holding a lock on the .wwebjs_auth profile
    // folder. Every subsequent launch attempt then fails with "the browser
    // is already running for this userDataDir" until that zombie process
    // happens to exit on its own. Force-kill it directly as a safety net.
    try {
      const browserProcess = client.pupBrowser && typeof client.pupBrowser.process === 'function'
        ? client.pupBrowser.process()
        : null;
      if (browserProcess && browserProcess.pid && !browserProcess.killed) {
        browserProcess.kill('SIGKILL');
        await new Promise(resolve => setTimeout(resolve, 500)); // let the OS release the profile lock
      }
    } catch (err) {
      console.warn('[archiver] Could not force-kill previous browser process:', err.message);
    }

    if (clearSessionOnReinit) {
      clearSessionOnReinit = false;
      try {
        fs.rmSync(SESSION_DIR, { recursive: true, force: true });
        console.log('[archiver] Cleared stale WhatsApp session - a fresh QR code will be generated.');
      } catch (err) {
        console.warn('[archiver] Could not clear session folder:', err.message);
      }
    }

    console.log(`[archiver] Reinitializing WhatsApp client (delay was ${delay}ms)...`);
    client = createClient();
    client.initialize().catch(err => {
      console.error('[archiver] Failed to reinitialize WhatsApp client:', err.message);
      scheduleReinit({ reason: err.message, clearSession: false });
    });
  }, delay);
}

async function runExport(label) {
  try {
    await exportToExcel();
    console.log(`[archiver] Excel export complete (${label}).`);
  } catch (err) {
    console.warn(`[archiver] Excel export failed (${label}), will retry next tick:`, err.message);
  }
}

cron.schedule(`*/${config.EXPORT_INTERVAL_MINUTES} * * * *`, () => runExport('scheduled'));

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[archiver] Received ${signal}, exporting final state and shutting down...`);
  if (reinitTimer) clearTimeout(reinitTimer);
  await runExport('shutdown');
  await notifier.flushAll();
  await new Promise(resolve => setTimeout(resolve, 3000)); // let the last messages leave
  store.close();
  await client.destroy();
  await dashboard.close();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Puppeteer/whatsapp-web.js frequently throws these as unhandled
// rejections/exceptions - OUTSIDE the normal 'disconnected'/'auth_failure'
// events - whenever the underlying Chrome page navigates or closes mid
// operation (which is exactly what happens the moment a device is unlinked,
// or WhatsApp Web reloads for any reason). They're expected/recoverable, not
// genuine bugs, so they should trigger the same in-process reconnect instead
// of tearing down the whole app (and its dashboard) via process.exit().
//
// Puppeteer's own error classes set `err.name` to their exact class name
// (ProtocolError, TargetCloseError, TimeoutError), so that's checked first;
// a message-substring list catches a few more without a matching class; and
// as a broad safety net, ANY error whose stack trace originates from inside
// puppeteer-core or whatsapp-web.js's own Client machinery is treated as
// inherent browser-automation flakiness rather than a bug in this app's own
// code - this avoids an endless whack-a-mole of exact error-string matching.
const RECOVERABLE_ERROR_NAMES = ['ProtocolError', 'TargetCloseError', 'TimeoutError'];
const RECOVERABLE_ERROR_PATTERNS = [
  'Execution context was destroyed',
  'Session closed',
  'Target closed',
  'Protocol error',
  'Connection closed',
  // whatsapp-web.js throws these two as plain strings, not Error objects
  'auth timeout',
  'ready timeout'
];

function isRecoverableClientError(err) {
  if (!err) return false;
  if (RECOVERABLE_ERROR_NAMES.includes(err.name)) return true;
  const message = err.message || String(err);
  if (RECOVERABLE_ERROR_PATTERNS.some(pattern => message.includes(pattern))) return true;
  const stack = err.stack || '';
  return stack.includes('puppeteer-core') || stack.includes('whatsapp-web.js');
}

// Always keeps the saved login, however often this happens: these errors also
// come from network drops and a slow PC, and clearing it would stop archiving
// until someone scans a new QR code. Only WhatsApp reporting a logout or an
// auth failure clears it.
function handleRecoverableError(err) {
  const reason = err.message || String(err);
  console.warn('[archiver] Recoverable Puppeteer/WhatsApp error, reconnecting in place:', reason);
  scheduleReinit({ reason, clearSession: false });
}

process.on('uncaughtException', err => {
  if (isRecoverableClientError(err)) return handleRecoverableError(err);
  console.error('[archiver] Uncaught exception, exiting so the scheduler can restart:', err);
  process.exit(1);
});

process.on('unhandledRejection', err => {
  if (isRecoverableClientError(err)) return handleRecoverableError(err);
  console.error('[archiver] Unhandled promise rejection, exiting so the scheduler can restart:', err);
  process.exit(1);
});

console.log(`[archiver] Starting up (pid ${process.pid})...`);
client = createClient();
client.initialize().catch(err => {
  console.error('[archiver] Failed to initialize WhatsApp client:', err);
  scheduleReinit({ reason: err.message, clearSession: false });
});
