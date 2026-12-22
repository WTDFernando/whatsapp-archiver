#!/usr/bin/env node

/**
 * Pre-flight check before running the full archiver
 * Tests all dependencies and configuration without connecting to WhatsApp
 */

const fs = require('fs');
const path = require('path');

console.log('\n=== WhatsApp Archiver - Pre-Flight Check ===\n');

const checks = [];

function check(name, fn) {
  try {
    fn();
    checks.push({ name, status: 'PASS', error: null });
    console.log(`✓ ${name}`);
  } catch (err) {
    checks.push({ name, status: 'FAIL', error: err.message });
    console.log(`✗ ${name}: ${err.message}`);
  }
}

// Check 1: Config file
check('Config file loads', () => {
  const config = require('./config');
  if (!config.BASE_DIR) throw new Error('BASE_DIR not defined');
  if (!config.DB_FILE) throw new Error('DB_FILE not defined');
  if (!config.LOG_FILE) throw new Error('LOG_FILE not defined');
});

// Check 2: Media handler
check('Media handler module', () => {
  const { saveMedia, safeName, getDateFolder, mediaSubfolder } = require('./mediaHandler');
  if (typeof safeName !== 'function') throw new Error('safeName is not a function');
  if (typeof getDateFolder !== 'function') throw new Error('getDateFolder is not a function');
  if (typeof mediaSubfolder !== 'function') throw new Error('mediaSubfolder is not a function');
});

// Check 3: Excel exporter
check('Excel exporter module', () => {
  const { exportToExcel } = require('./excelExporter');
  if (typeof exportToExcel !== 'function') throw new Error('exportToExcel is not a function');
});

// Check 4: Message store (SQLite)
check('Message store (SQLite) module', () => {
  const store = require('./messageStore');
  if (typeof store.insertMessage !== 'function') throw new Error('insertMessage is not a function');
  if (typeof store.getAllMessages !== 'function') throw new Error('getAllMessages is not a function');
  if (typeof store.getDailySummary !== 'function') throw new Error('getDailySummary is not a function');
  if (typeof store.getActionItems !== 'function') throw new Error('getActionItems is not a function');
});

// Check 5: Action detector
check('Action detector module', () => {
  const { isActionItem } = require('./actionDetector');
  if (typeof isActionItem !== 'function') throw new Error('isActionItem is not a function');
  if (!isActionItem('Can you help?')) throw new Error('Action detection not working');
});

// Check 6: Dependencies
check('whatsapp-web.js dependency', () => {
  const { Client, LocalAuth } = require('whatsapp-web.js');
  if (!Client) throw new Error('Client not available');
  if (!LocalAuth) throw new Error('LocalAuth not available');
});

check('better-sqlite3 dependency', () => {
  const Database = require('better-sqlite3');
  if (!Database) throw new Error('Database constructor not available');
});

check('exceljs dependency', () => {
  const ExcelJS = require('exceljs');
  if (!ExcelJS.Workbook) throw new Error('Workbook class not available');
});

check('node-cron dependency', () => {
  const cron = require('node-cron');
  if (typeof cron.schedule !== 'function') throw new Error('schedule function not available');
});

check('qrcode-terminal dependency', () => {
  const qrcode = require('qrcode-terminal');
  if (typeof qrcode.generate !== 'function') throw new Error('generate function not available');
});

// Print summary
console.log('\n=== Summary ===\n');
const passed = checks.filter(c => c.status === 'PASS').length;
const failed = checks.filter(c => c.status === 'FAIL').length;
console.log(`Passed: ${passed}/${checks.length}`);
console.log(`Failed: ${failed}/${checks.length}`);

if (failed === 0) {
  console.log('\n✓ All checks passed! You can now run: node index.js\n');
  process.exit(0);
} else {
  console.log('\n✗ Some checks failed. Please fix the issues above.\n');
  process.exit(1);
}
