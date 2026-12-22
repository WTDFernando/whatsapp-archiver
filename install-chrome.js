// Downloads the Chrome that Puppeteer needs. Used by setup.ps1 instead of
// Puppeteer's own install.mjs, which on Node.js 26 stops partway through
// unpacking yet still reports success, leaving a folder with no chrome.exe.
//
// Unpacks into a temporary folder and moves it into place only once complete,
// so an interrupted install can simply be run again.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const puppeteer = require('puppeteer');
const { Browser, Cache, detectBrowserPlatform, getDownloadUrl } = require('@puppeteer/browsers');
const { PUPPETEER_REVISIONS } = require('puppeteer-core/internal/revisions.js');
const { cacheDirectory } = require('./.puppeteerrc.cjs');

const windows = process.platform === 'win32';
// Full paths, so a different curl/tar on PATH (such as Git's) is never used.
const system32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const curl = windows ? path.join(system32, 'curl.exe') : 'curl';

function run(command, args) {
  execFileSync(command, args, { stdio: 'inherit' });
}

function main() {
  const platform = detectBrowserPlatform();
  const buildId = PUPPETEER_REVISIONS.chrome;
  const targetDir = new Cache(cacheDirectory).installationDir(Browser.CHROME, platform, buildId);
  const chromePath = puppeteer.executablePath();

  if (!path.resolve(chromePath).startsWith(path.resolve(targetDir) + path.sep)) {
    throw new Error(`Puppeteer is set to use a different Chrome: ${chromePath}`);
  }
  if (fs.existsSync(chromePath)) {
    console.log(`Chrome ${buildId} is already installed.`);
    return;
  }

  const tempDir = path.join(cacheDirectory, 'unpacking');
  const zipFile = path.join(cacheDirectory, 'chrome.zip');
  fs.rmSync(tempDir, { recursive: true, force: true });
  fs.mkdirSync(tempDir, { recursive: true });
  try {
    run(curl, ['-fL', '--retry', '3', '-o', zipFile, getDownloadUrl(Browser.CHROME, platform, buildId).href]);
    console.log('Unpacking Chrome...');
    if (windows) run(path.join(system32, 'tar.exe'), ['-xf', zipFile, '-C', tempDir]);
    else run('unzip', ['-q', zipFile, '-d', tempDir]);

    if (!fs.existsSync(path.join(tempDir, path.relative(targetDir, chromePath)))) {
      throw new Error('Chrome is missing after unpacking - antivirus may have removed it.');
    }
    fs.rmSync(targetDir, { recursive: true, force: true }); // left by a failed install
    fs.mkdirSync(path.dirname(targetDir), { recursive: true });
    fs.renameSync(tempDir, targetDir);
  } finally {
    fs.rmSync(zipFile, { force: true });
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  console.log(`Chrome ${buildId} installed.`);
}

try {
  main();
} catch (err) {
  console.error('Could not install Chrome:', err.message);
  process.exit(1);
}
