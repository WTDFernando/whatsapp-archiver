const config = require('./config');

function isActionItem(text) {
  const lower = (text || '').toLowerCase().trim();
  if (!lower) return false;
  if (lower.endsWith('?')) return true;
  return config.ACTION_KEYWORDS.some(k => lower.includes(k));
}

module.exports = { isActionItem };
