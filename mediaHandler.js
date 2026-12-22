const fs = require('fs');
const path = require('path');
const config = require('./config');
const { downloadMedia } = require('./mediaDownloader');

const FILE_LABELS = { images: 'photo', videos: 'video', audio: 'voice', documents: 'file' };
const EXTENSIONS = { jpeg: 'jpg', quicktime: 'mov', plain: 'txt', 'octet-stream': 'bin' };

// Makes a name safe to use as a Windows file or folder name.
function safeName(name) {
  return (name || 'Unknown').toString()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[\s.]+$/, '')
    .trim() || 'Unknown';
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function getDateFolder(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// "4.00 - 5.00 pm", or "11.00 am - 12.00 pm" when am/pm changes
function hourRange(d) {
  const start = d.getHours();
  const end = (start + 1) % 24;
  const clock = h => `${h % 12 || 12}.00`;
  const half = h => (h < 12 ? 'am' : 'pm');
  return `${clock(start)}${half(start) === half(end) ? '' : ` ${half(start)}`} - ${clock(end)} ${half(end)}`;
}

function mediaSubfolder(mimetype) {
  if (mimetype.startsWith('image')) return 'images';
  if (mimetype.startsWith('video')) return 'videos';
  if (mimetype.startsWith('audio')) return 'audio';
  return 'documents';
}

// Saves a message's file as <day>/<group> - <hour>/<HH-MM>_photo1.jpg.
// Returns null if the message has no file; throws if it can't be downloaded.
async function saveMedia(msg, { identity, sentAt }) {
  const media = await downloadMedia(msg);
  if (!media) return null;

  const mimetype = media.mimetype || 'application/octet-stream';
  const mediaType = mediaSubfolder(mimetype);
  const dirPath = path.join(config.BASE_DIR, getDateFolder(sentAt), `${safeName(identity)} - ${hourRange(sentAt)}`);
  fs.mkdirSync(dirPath, { recursive: true });

  const time = `${pad(sentAt.getHours())}-${pad(sentAt.getMinutes())}`;
  const original = mediaType === 'documents' && media.filename ? path.parse(safeName(media.filename)) : null;
  const subtype = (mimetype.split('/')[1] || 'bin').split(';')[0];
  const ext = original ? original.ext : `.${EXTENSIONS[subtype] || subtype}`;
  const contents = Buffer.from(media.data, 'base64');

  for (let n = 1; ; n++) {
    const label = original ? original.name + (n > 1 ? `_${n}` : '') : `${FILE_LABELS[mediaType]}${n}`;
    const savedFileName = `${time}_${label}${ext}`;
    try {
      // 'wx' refuses to overwrite, so an existing file is never lost.
      fs.writeFileSync(path.join(dirPath, savedFileName), contents, { flag: 'wx' });
      return { savedFileName, mediaType, dirPath };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
}

module.exports = { saveMedia, safeName, getDateFolder, mediaSubfolder };
