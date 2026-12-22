const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const store = require('./messageStore');

const HEADER_FILL = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFD9E1F2' }
};

function styleHeaderRow(sheet, colCount) {
  const row = sheet.getRow(1);
  row.font = { bold: true };
  row.eachCell({ includeEmpty: true }, cell => {
    cell.fill = HEADER_FILL;
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colCount } };
}

function autoSizeColumns(sheet) {
  sheet.columns.forEach(col => {
    let maxLen = 10;
    col.eachCell({ includeEmpty: true }, cell => {
      const len = (cell.value || '').toString().length;
      if (len > maxLen) maxLen = len;
    });
    col.width = Math.min(maxLen + 2, 60);
  });
}

// Times are stored as text ("4:14:58 PM"), which doesn't sort correctly.
function timeInSeconds(time) {
  const m = /(\d+):(\d+)(?::(\d+))?\s*([ap])?/i.exec(time || '');
  if (!m) return 0;
  const hour = m[4] ? (Number(m[1]) % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0) : Number(m[1]);
  return hour * 3600 + Number(m[2]) * 60 + Number(m[3] || 0);
}

async function exportToExcel() {
  const wb = new ExcelJS.Workbook();

  const raw = wb.addWorksheet('Raw Log');
  raw.addRow(['Date', 'Time', 'Type', 'Name', 'Message', 'Media Type', 'File Name']);
  styleHeaderRow(raw, 7);
  const messages = store.getAllMessages().sort((a, b) =>
    a.date.localeCompare(b.date) || timeInSeconds(a.time) - timeInSeconds(b.time) || a.id - b.id);
  for (const m of messages) {
    raw.addRow([m.date, m.time, m.type, m.name, m.text, m.media_type, m.file_name]);
  }
  autoSizeColumns(raw);

  const summary = wb.addWorksheet('Daily Summary');
  summary.addRow(['Date', 'Name', 'Type', 'Message Count', 'Media Count']);
  styleHeaderRow(summary, 5);
  for (const s of store.getDailySummary()) {
    summary.addRow([s.date, s.name, s.type, s.messageCount, s.mediaCount]);
  }
  autoSizeColumns(summary);

  const actions = wb.addWorksheet('Action Items');
  actions.addRow(['Date', 'Name', 'Message', 'Status']);
  styleHeaderRow(actions, 4);
  for (const a of store.getActionItems()) {
    actions.addRow([a.date, a.name, a.text, a.status || 'Pending']);
  }
  autoSizeColumns(actions);

  // The configured folder may not exist yet (e.g. just changed via the
  // Settings page to a brand-new location) - create it rather than fail.
  fs.mkdirSync(path.dirname(config.LOG_FILE), { recursive: true });

  const tmpFile = `${config.LOG_FILE}.tmp`;
  await wb.xlsx.writeFile(tmpFile);

  // MessageLog.xlsx may be briefly locked (open in Excel, antivirus scan, cloud
  // sync). Retry a few times before giving up; the .tmp file is left in place
  // so the next export cycle can still pick up from a consistent state.
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      fs.renameSync(tmpFile, config.LOG_FILE);
      return;
    } catch (err) {
      if (err.code !== 'EPERM' && err.code !== 'EBUSY') throw err;
      if (attempt === maxAttempts) {
        throw new Error(
          `Could not update ${config.LOG_FILE} - it is likely open in Excel or another program. ` +
          `Data is safely stored in the database and will be written on the next export attempt. Close the file and it will sync automatically.`
        );
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
}

module.exports = { exportToExcel };
