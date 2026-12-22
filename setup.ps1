# WhatsApp Archiver - First-Time Setup
# Run this once on a new PC after extracting the project files.
# It installs dependencies (and applies the required WhatsApp Web compatibility
# patch automatically) but does NOT start the bot or set up auto-start yet.
#
# Normally you don't need to run this directly - INSTALL.bat / Install-WhatsAppArchiver.ps1
# calls it automatically as part of the full one-click setup.

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "WhatsApp Archiver - First-Time Setup" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# 1. Resolve Node.js - prefer the bundled copy under vendor\node (no system
#    install required); fall back to any system-installed Node.js on PATH.
Write-Host "[1/3] Checking Node.js..." -ForegroundColor Yellow
$BundledNode = Join-Path $PSScriptRoot 'vendor\node\node.exe'
$BundledNpm  = Join-Path $PSScriptRoot 'vendor\node\npm.cmd'
if (Test-Path $BundledNode) {
    $NodeExe = $BundledNode
    $NpmCmd  = $BundledNpm
    Write-Host "[OK] Using bundled Node.js (vendor\node)" -ForegroundColor Green
} else {
    $sysNode = Get-Command node.exe -ErrorAction SilentlyContinue
    $sysNpm  = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $sysNode -or -not $sysNpm) {
        Write-Host "[FAIL] No bundled Node.js found (vendor\node is missing) and no system Node.js is installed." -ForegroundColor Red
        Write-Host ""
        Write-Host "Either re-extract the deployment package (it should include a vendor\node folder)," -ForegroundColor Yellow
        Write-Host "or install Node.js LTS yourself from https://nodejs.org and run this script again." -ForegroundColor Yellow
        exit 1
    }
    $NodeExe = $sysNode.Source
    $NpmCmd  = $sysNpm.Source
    Write-Host "[OK] Using system Node.js: $NodeExe" -ForegroundColor Green
}

$nodeVersion = & $NodeExe --version
Write-Host "    Version: $nodeVersion" -ForegroundColor Green
$versionNumber = [int]($nodeVersion -replace 'v(\d+)\..*', '$1')
if ($versionNumber -lt 18) {
    Write-Host "[WARN] Node.js $nodeVersion is quite old. Version 18 or later is recommended." -ForegroundColor Yellow
}
Write-Host ""

# 2. Install dependencies, then apply Chromium download + compatibility patches
#    as explicit steps rather than via npm's own lifecycle scripts.
#
#    Why: current npm versions add an implicit "node-gyp rebuild" step for any
#    package containing a binding.gyp file (better-sqlite3 does, for its
#    optional from-source build path) even when that package's own manifest
#    sets "gypfile": false to opt out. On a PC without Visual Studio's C++
#    build tools this fails outright, even though better-sqlite3 ships a
#    working prebuilt binary that resolves fine at require() time regardless.
#    --ignore-scripts skips that broken step (and every other lifecycle
#    script); we then run only the two scripts we actually need ourselves:
#    Puppeteer's Chromium download and patch-package.
#
#    Chromium's cache directory is pinned to a project-relative folder via
#    .puppeteerrc.cjs (not the default, which is under the CURRENT user's
#    profile) so the bot still finds it later regardless of which account
#    runs the scheduled task, or if launched manually by a different account.
Write-Host "[2/3] Installing dependencies (this needs internet access and can take several minutes)..." -ForegroundColor Yellow

& $NpmCmd install --ignore-scripts
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] npm install failed. See the error above." -ForegroundColor Red
    exit 1
}

Write-Host "    Downloading Chromium for whatsapp-web.js (~200MB, needs internet)..." -ForegroundColor Yellow
$puppeteerDir = Join-Path $PSScriptRoot 'node_modules\puppeteer'
Push-Location $puppeteerDir
& $NodeExe 'install.mjs'
$puppeteerExit = $LASTEXITCODE
Pop-Location
if ($puppeteerExit -ne 0) {
    Write-Host "[FAIL] Chromium download failed. See the error above." -ForegroundColor Red
    exit 1
}

Write-Host "    Applying compatibility patches (whatsapp-web.js, better-sqlite3)..." -ForegroundColor Yellow
& $NodeExe (Join-Path $PSScriptRoot 'node_modules\patch-package\dist\index.js')
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] Applying patches failed. See the error above." -ForegroundColor Red
    exit 1
}

Write-Host "[OK] Dependencies installed, Chromium downloaded, patches applied" -ForegroundColor Green
Write-Host ""

# 3. Run the pre-flight check
Write-Host "[3/3] Running pre-flight check..." -ForegroundColor Yellow
& $NodeExe test-setup.js
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] Pre-flight check failed. See the error above." -ForegroundColor Red
    exit 1
}
Write-Host ""

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Setup complete!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next step: run the app for the first time and scan the QR code:" -ForegroundColor Cyan
Write-Host "    node index.js" -ForegroundColor White
Write-Host ""
Write-Host "Once you see the ready message, press Ctrl+C to stop it," -ForegroundColor Cyan
Write-Host "then run install-autostart.ps1 to make it start automatically and run in the background." -ForegroundColor Cyan
