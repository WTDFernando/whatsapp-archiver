const Database = require('better-sqlite3');
const config = require('./config');

const db = new Database(config.DB_FILE);
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    time TEXT NOT NULL,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    text TEXT,
    media_type TEXT,
    file_name TEXT,
    is_action_item INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_messages_date_name ON messages(date, name);
`);

// Additive migration: add the `status` column (Pending/Done for action items)
// to databases created before this column existed. Never drops/rebuilds the
// table - existing rows just default to 'Pending'.
const existingColumns = db.prepare("PRAGMA table_info(messages)").all().map(c => c.name);
if (!existingColumns.includes('status')) {
  db.exec(`ALTER TABLE messages ADD COLUMN status TEXT NOT NULL DEFAULT 'Pending'`);
}
// WhatsApp's own message id, so catching up never saves the same file twice.
// A message whose file could not be saved is stored as 'failed:<id>' so that
// it is tried again.
if (!existingColumns.includes('message_id')) {
  db.exec('ALTER TABLE messages ADD COLUMN message_id TEXT');
}

// Catching up never goes back further than this: the last message recorded
// before this feature existed, or the first time the program ever ran.
db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL)');
db.prepare(`
  INSERT OR IGNORE INTO meta (key, value)
  VALUES ('catch_up_from', COALESCE((SELECT MAX(created_at) FROM messages), ?))
`).run(Date.now());

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_messages_message_id ON messages(message_id);
  CREATE INDEX IF NOT EXISTS idx_messages_date ON messages(date);
  CREATE INDEX IF NOT EXISTS idx_messages_name_date ON messages(name, date);
  CREATE INDEX IF NOT EXISTS idx_messages_action_status ON messages(is_action_item, status) WHERE is_action_item = 1;
  CREATE INDEX IF NOT EXISTS idx_messages_media_type ON messages(media_type) WHERE media_type != '';
`);

// Everything shown in the dashboard and Excel sheet reads from this view, so
// private chats recorded by older versions never appear.
db.exec(`CREATE TEMP VIEW group_messages AS SELECT * FROM messages WHERE type = 'Group'`);

const insertStmt = db.prepare(`
  INSERT INTO messages (date, time, type, name, text, media_type, file_name, is_action_item, created_at, message_id)
  VALUES (@date, @time, @type, @name, @text, @mediaType, @fileName, @isActionItem, @createdAt, @messageId)
`);

function insertMessage({ date, time, type, name, text, mediaType, fileName, isActionItem, messageId, failed }) {
  db.prepare('DELETE FROM messages WHERE message_id = ?').run(`failed:${messageId}`);
  insertStmt.run({
    date,
    time,
    type,
    name,
    text: text || '',
    mediaType: mediaType || '',
    fileName: fileName || '',
    isActionItem: isActionItem ? 1 : 0,
    createdAt: Date.now(),
    messageId: failed ? `failed:${messageId}` : messageId
  });
}

function hasMessage(messageId) {
  return !!db.prepare('SELECT 1 FROM messages WHERE message_id = ?').get(messageId);
}

function getCatchUpFrom() {
  return db.prepare("SELECT value FROM meta WHERE key = 'catch_up_from'").get().value;
}

function getAllMessages() {
  return db.prepare('SELECT * FROM group_messages ORDER BY date ASC, time ASC, id ASC').all();
}

function getDailySummary() {
  return db.prepare(`
    SELECT
      date,
      name,
      type,
      COUNT(*) AS messageCount,
      SUM(CASE WHEN media_type != '' THEN 1 ELSE 0 END) AS mediaCount
    FROM group_messages
    GROUP BY date, name, type
    ORDER BY date ASC, name ASC
  `).all();
}

function getActionItems() {
  return db.prepare(`
    SELECT id, date, name, text, status
    FROM group_messages
    WHERE is_action_item = 1
    ORDER BY date ASC, name ASC
  `).all();
}

// Aggregated stats for the dashboard's summary tiles/charts, optionally
// bounded to a date range (inclusive, 'YYYY-MM-DD' strings).
function getSummary({ startDate, endDate } = {}) {
  const where = [];
  const params = {};
  if (startDate) { where.push('date >= @startDate'); params.startDate = startDate; }
  if (endDate) { where.push('date <= @endDate'); params.endDate = endDate; }
  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const totals = db.prepare(`
    SELECT
      COUNT(*) AS totalMessages,
      COUNT(DISTINCT name) AS totalChats,
      SUM(CASE WHEN media_type != '' THEN 1 ELSE 0 END) AS totalMedia
    FROM group_messages
    ${whereClause}
  `).get(params);

  const byChat = db.prepare(`
    SELECT name, type, COUNT(*) AS messageCount,
           SUM(CASE WHEN media_type != '' THEN 1 ELSE 0 END) AS mediaCount
    FROM group_messages
    ${whereClause}
    GROUP BY name, type
    ORDER BY messageCount DESC
  `).all(params);

  const byMediaType = db.prepare(`
    SELECT media_type AS mediaType, COUNT(*) AS count
    FROM group_messages
    ${whereClause ? whereClause + " AND media_type != ''" : "WHERE media_type != ''"}
    GROUP BY media_type
    ORDER BY count DESC
  `).all(params);

  return {
    totalMessages: totals.totalMessages || 0,
    totalChats: totals.totalChats || 0,
    totalMedia: totals.totalMedia || 0,
    byChat,
    byMediaType
  };
}

// Paginated, filterable message search backing both the Search panel and the
// Raw Log browse view. All filters are optional and combine with AND.
function searchMessages({ startDate, endDate, name, mediaType, q, type, page = 1, pageSize = 50 } = {}) {
  const where = [];
  const params = {};
  if (startDate) { where.push('date >= @startDate'); params.startDate = startDate; }
  if (endDate) { where.push('date <= @endDate'); params.endDate = endDate; }
  if (name) { where.push('name = @name'); params.name = name; }
  if (mediaType) { where.push('media_type = @mediaType'); params.mediaType = mediaType; }
  if (type) { where.push('type = @type'); params.type = type; }
  if (q) { where.push('text LIKE @q'); params.q = `%${q}%`; }
  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const total = db.prepare(`SELECT COUNT(*) AS count FROM group_messages ${whereClause}`).get(params).count;

  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safePageSize = Math.min(200, Math.max(1, parseInt(pageSize, 10) || 50));
  const offset = (safePage - 1) * safePageSize;

  const rows = db.prepare(`
    SELECT * FROM group_messages
    ${whereClause}
    ORDER BY date DESC, time DESC, id DESC
    LIMIT @limit OFFSET @offset
  `).all({ ...params, limit: safePageSize, offset });

  return { rows, total, page: safePage, pageSize: safePageSize };
}

// Distinct chats with basic stats, used to populate filter dropdowns and the
// per-chat action items view.
function getChatList() {
  return db.prepare(`
    SELECT name, type, COUNT(*) AS messageCount, MAX(date) AS lastDate
    FROM group_messages
    GROUP BY name, type
    ORDER BY lastDate DESC
  `).all();
}

function getActionItemsFiltered({ name, status } = {}) {
  const where = ['is_action_item = 1'];
  const params = {};
  if (name) { where.push('name = @name'); params.name = name; }
  if (status) { where.push('status = @status'); params.status = status; }

  return db.prepare(`
    SELECT id, date, name, text, status
    FROM group_messages
    WHERE ${where.join(' AND ')}
    ORDER BY date DESC, id DESC
  `).all(params);
}

function setActionItemStatus(id, status) {
  const result = db.prepare(`
    UPDATE messages SET status = @status
    WHERE id = @id AND is_action_item = 1
  `).run({ id, status });
  return result.changes;
}

function close() {
  db.close();
}

module.exports = {
  insertMessage,
  hasMessage,
  getCatchUpFrom,
  getAllMessages,
  getDailySummary,
  getActionItems,
  getSummary,
  searchMessages,
  getChatList,
  getActionItemsFiltered,
  setActionItemStatus,
  close
};
