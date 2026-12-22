// Downloads a message's file through WhatsApp Web's own download manager.
//
// Used instead of whatsapp-web.js's msg.downloadMedia(), which currently fails
// in two ways:
//   - it doesn't pass the file's mimetype, so WhatsApp rejects the download
//     (https://github.com/wwebjs/whatsapp-web.js/issues/201908)
//   - photos sent together as an album arrive as type 'unknown', with the file
//     details still packed inside the raw message
//     (https://github.com/wwebjs/whatsapp-web.js/issues/201952)

const RETRY_DELAYS_MS = [2000, 5000];

// Runs inside the WhatsApp Web page. Returns { data, mimetype, filename },
// { none: true } if the message has no file, or { error }.
async function downloadInPage(serializedId, bareId) {
  try {
    const { Msg } = window.require('WAWebCollections');
    const msg = Msg.get(serializedId) || Msg.getModelsArray().find(m => m.id && m.id.id === bareId);
    if (!msg) return { error: 'message not found' };

    const toBase64 = value => {
      if (!value || typeof value === 'string') return value;
      const bytes = value instanceof ArrayBuffer
        ? new Uint8Array(value)
        : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      return btoa(String.fromCharCode(...bytes));
    };

    let file = null;
    if (msg.directPath) {
      file = {
        directPath: msg.directPath,
        encFilehash: msg.encFilehash,
        filehash: msg.filehash,
        mediaKey: msg.mediaKey,
        mediaKeyTimestamp: msg.mediaKeyTimestamp,
        type: msg.type,
        mimetype: msg.mimetype,
        filename: msg.filename
      };
    } else {
      const expectsFile = ['image', 'video', 'document', 'audio'].includes(msg.futureproofType || msg.__x_futureproofType);
      const raw = msg.plainProtobufBytes || msg.__x_plainProtobufBytes;
      if (!raw) return expectsFile ? { error: 'album item has no file details' } : { none: true };

      const pb = window.require('WAWebProtobufsE2E.pb');
      const decoded = window.require('decodeProtobuf').decodeProtobuf(pb.MessageSpec || pb.Message, raw);
      const kinds = { imageMessage: 'image', videoMessage: 'video', documentMessage: 'document', audioMessage: 'audio' };
      const find = (node, depth) => {
        if (!node || typeof node !== 'object' || depth > 8) return null;
        for (const key of Object.keys(kinds)) {
          if (node[key] && node[key].directPath) return { type: kinds[key], m: node[key] };
        }
        for (const key of Object.keys(node)) {
          const hit = find(node[key], depth + 1);
          if (hit) return hit;
        }
        return null;
      };
      const hit = find(decoded, 0);
      if (!hit) return expectsFile ? { error: 'album item has no file details' } : { none: true };
      file = {
        directPath: hit.m.directPath,
        encFilehash: toBase64(hit.m.fileEncSha256),
        filehash: toBase64(hit.m.fileSha256),
        mediaKey: toBase64(hit.m.mediaKey),
        mediaKeyTimestamp: Number(hit.m.mediaKeyTimestamp),
        type: hit.type,
        mimetype: hit.m.mimetype,
        filename: hit.m.fileName
      };
    }

    const qpl = { addAnnotations() { return this; }, addPoint() { return this; } };
    const { filename, ...request } = file;
    const bytes = await window.require('WAWebDownloadManager').downloadManager.downloadAndMaybeDecrypt({
      ...request,
      signal: new AbortController().signal,
      downloadQpl: qpl
    });
    return {
      data: await window.WWebJS.arrayBufferToBase64Async(bytes),
      mimetype: file.mimetype,
      filename
    };
  } catch (e) {
    return { error: [e && e.name, e && e.message, e && e.status].filter(Boolean).join(' ') || String(e) };
  }
}

// Returns { data, mimetype, filename }, or null if the message has no file.
// Throws if there is a file but it could not be downloaded.
async function downloadMedia(msg) {
  for (let attempt = 0; ; attempt++) {
    let result;
    try {
      result = await msg.client.pupPage.evaluate(downloadInPage, msg.id._serialized, msg.id.id);
    } catch (err) {
      result = { error: err.message };
    }
    if (result.none) return null;
    if (result.data) return result;
    if (attempt >= RETRY_DELAYS_MS.length) throw new Error(result.error || 'empty file');
    await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
  }
}

module.exports = { downloadMedia };
