const fs = require('fs');
const path = require('path');
const config = require('./config');

const SETTINGS_FILE = path.join(__dirname, 'settings.json');

// Used when settings.json doesn't exist yet, such as on a new PC.
const DEFAULTS = {
  BASE_DIR: path.join(__dirname, 'Client Works'),
  LOG_FILE: path.join(__dirname, 'Client Works', 'MessageLog.xlsx')
};

// Keys a user is allowed to override via the dashboard's Settings page.
// DB_FILE is intentionally not user-settable (messageStore.js opens its
// connection once at module load; relocating it live would desync readers).
const EDITABLE_KEYS = ['BASE_DIR', 'LOG_FILE', 'DASHBOARD_PORT'];

// Settings whose current value can only take effect after a process restart
// (the HTTP server is already bound to the old DASHBOARD_PORT by the time a
// change is saved).
const RESTART_REQUIRED_KEYS = ['DASHBOARD_PORT'];

function readSettingsFile() {
  try {
    if (!fs.existsSync(SETTINGS_FILE)) return {};
    return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  } catch (err) {
    console.warn('[settingsManager] Could not read settings.json, using defaults:', err.message);
    return {};
  }
}

function writeSettingsFile(settings) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

// The Settings page's "Excel log file path" field is easy to fill in with
// just a folder (e.g. picked/pasted without a filename) - if so, no .xlsx
// ever gets written there since exportToExcel() writes to the exact path
// given. Treat anything that's an existing directory, or that doesn't look
// like a .xlsx filename, as "put MessageLog.xlsx inside this folder".
function normalizeLogFilePath(rawPath) {
  const trimmed = String(rawPath || '').trim();
  if (!trimmed) return trimmed;

  let isExistingDir = false;
  try {
    isExistingDir = fs.statSync(trimmed).isDirectory();
  } catch (err) {
    // path doesn't exist yet - fall through to the extension check below
  }

  if (isExistingDir || !/\.xlsx$/i.test(trimmed)) {
    return path.join(trimmed, 'MessageLog.xlsx');
  }
  return trimmed;
}

// Loads settings.json over config.js's defaults and mutates the shared
// `config` object in place, since every module already did
// `const config = require('./config')` and reads properties off it at
// call-time (not at require-time) - so this is enough to make the override
// visible everywhere with zero changes to those call sites.
function loadSettings() {
  const saved = readSettingsFile();
  Object.assign(config, DEFAULTS, saved);
  return { ...config };
}

function getSettings() {
  return { ...config };
}

function updateSettings(partial) {
  const unknownKeys = Object.keys(partial).filter(k => !EDITABLE_KEYS.includes(k));
  if (unknownKeys.length) {
    const err = new Error(`Unknown or non-editable setting key(s): ${unknownKeys.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  if (partial.LOG_FILE) {
    partial = { ...partial, LOG_FILE: normalizeLogFilePath(partial.LOG_FILE) };
  }

  const current = readSettingsFile();
  const merged = { ...current, ...partial };
  writeSettingsFile(merged);
  Object.assign(config, partial);

  const restartRequired = Object.keys(partial).filter(k => RESTART_REQUIRED_KEYS.includes(k));
  const applied = Object.keys(partial).filter(k => !restartRequired.includes(k));
  return { applied, restartRequired, settings: { ...config } };
}

module.exports = { loadSettings, getSettings, updateSettings, EDITABLE_KEYS };
