const config = require('./config');
const { isClientGroup, clientName } = require('./clientGroups');

const LABELS = {
  images: ['photo', 'photos'],
  videos: ['video', 'videos'],
  audio: ['voice message', 'voice messages'],
  documents: ['file', 'files']
};

// "4.14pm", with the date added if it wasn't today
function formatTime(date) {
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const time = `${date.getHours() % 12 || 12}.${minutes}${date.getHours() < 12 ? 'am' : 'pm'}`;
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${time} on ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}

function buildText(groupName, counts, firstAt) {
  const parts = Object.keys(LABELS)
    .filter(kind => counts[kind])
    .map(kind => `${counts[kind]} ${LABELS[kind][counts[kind] === 1 ? 0 : 1]}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return `${clientName(groupName)} sent ${list} at ${formatTime(firstAt)} and ${total === 1 ? 'it has' : 'they have'} been downloaded.`;
}

// Sends one message per batch of files, to the group the files came from.
// A batch ends when no file has arrived, and none is still downloading, for
// config.NOTIFY_AFTER_SECONDS.
function createNotifier(send) {
  const batches = new Map();

  async function flush(chatId) {
    const batch = batches.get(chatId);
    batches.delete(chatId);
    if (!batch.firstAt) return; // nothing was saved
    if (config.SEND_GROUP_MESSAGES !== true) return; // turned off in config.js

    // Safety check: never message a private chat or any other group.
    if (!chatId.endsWith('@g.us') || !isClientGroup(batch.groupName)) return;

    try {
      await send(chatId, buildText(batch.groupName, batch.counts, batch.firstAt));
      console.log(`[notifier] Sent a message to ${batch.groupName}`);
    } catch (err) {
      console.error(`[notifier] Could not send the message to ${batch.groupName}:`, err.message);
    }
  }

  // Call before a download starts.
  function begin(chatId, groupName) {
    if (!batches.has(chatId)) batches.set(chatId, { groupName, counts: {}, pending: 0, firstAt: null, timer: null });
    const batch = batches.get(chatId);
    clearTimeout(batch.timer);
    batch.pending++;
  }

  // Call when it finishes; kind is null if nothing was saved.
  function end(chatId, kind, sentAt) {
    const batch = batches.get(chatId);
    if (!batch) return; // already sent by flushAll
    batch.pending--;
    if (kind) {
      batch.counts[kind] = (batch.counts[kind] || 0) + 1;
      if (!batch.firstAt || sentAt < batch.firstAt) batch.firstAt = sentAt;
    }
    if (batch.pending === 0) {
      batch.timer = setTimeout(() => flush(chatId), config.NOTIFY_AFTER_SECONDS * 1000);
    }
  }

  // Sends any waiting messages now, so closing the program doesn't lose them.
  async function flushAll() {
    for (const [chatId, batch] of [...batches]) {
      clearTimeout(batch.timer);
      await flush(chatId);
    }
  }

  return { begin, end, flushAll };
}

module.exports = { createNotifier };
