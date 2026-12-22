const path = require('path');

module.exports = {
  BASE_DIR: path.join(__dirname, 'Downloads'),
  DB_FILE: path.join(__dirname, 'archive.db'),
  LOG_FILE: path.join(__dirname, 'MessageLog.xlsx'),
  STATE_FILE: path.join(__dirname, 'state.json'),
  DASHBOARD_PORT: 3939,

  // Only WhatsApp groups whose name starts with this are processed.
  CLIENT_GROUP_PREFIX: 'FB Manager-',

  // Set to true to post a "sent 5 photos ... downloaded" message in client
  // groups. While false, files are saved but nothing is ever sent.
  SEND_GROUP_MESSAGES: false,

  // How long a client group must be quiet before its "sent 5 photos" message.
  NOTIFY_AFTER_SECONDS: 10 * 60,

  // On startup, save files sent to client groups while the program was off,
  // going back at most this many days.
  CATCH_UP_DAYS: 7,

  ACTION_KEYWORDS: [
    'please', 'can you', 'need', 'asap', 'urgent',
    'deadline', 'by tomorrow', 'by today', 'kindly', 'required'
  ],

  // How often (minutes) the SQLite store is exported into MessageLog.xlsx.
  EXPORT_INTERVAL_MINUTES: 5
};
