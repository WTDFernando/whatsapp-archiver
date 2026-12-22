# WhatsApp Archiver - One-Click Installer
#
# Run this (or double-click INSTALL.bat) on a brand-new client PC. It will:
#   1. Use the bundled Node.js (vendor\node) - nothing to install system-wide
#   2. Install dependencies and apply the required compatibility patch
#   3. Run the bot so you can scan the WhatsApp QR code, then continue automatically
#   4. Register it to start when you log in to Windows and restart itself if it ever crashes
#
# No Administrator/UAC prompt needed - everything here (dependencies inside
# this folder, and a scheduled task that runs as your own account) works with
# a standard user account. The only manual step is scanning the QR code.

$ErrorActionPreference = 'Stop'
$ProjectDir = $PSScriptRoot
Set-Location -Path $ProjectDir

try {

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "WhatsApp Archiver - One-Click Installer" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# ---------------------------------------------------------------------------
# Step 1: Resolve bundled Node.js
# ---------------------------------------------------------------------------
$BundledNode = Join-Path $ProjectDir 'vendor\node\node.exe'
if (-not (Test-Path $BundledNode)) {
    $sysNode = Get-Command node.exe -ErrorAction SilentlyContinue
    if (-not $sysNode) {
        Write-Host "[FAIL] No bundled Node.js found (vendor\node is missing or this package wasn't built with build-deployment-package.ps1) and no system Node.js is installed." -ForegroundColor Red
        Write-Host "Re-download/extract the deployment package, or install Node.js from https://nodejs.org and re-run." -ForegroundColor Yellow
        exit 1
    }
    Write-Host "[WARN] vendor\node not found - falling back to system Node.js at $($sysNode.Source)" -ForegroundColor Yellow
} else {
    Write-Host "[OK] Bundled Node.js found." -ForegroundColor Green
}
Write-Host ""

# ---------------------------------------------------------------------------
# Step 2: Install dependencies + pre-flight check (delegates to setup.ps1)
# ---------------------------------------------------------------------------
Write-Host "[Step 1 of 3] Installing dependencies..." -ForegroundColor Cyan
powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ProjectDir 'setup.ps1')
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] Setup step failed - see the error above." -ForegroundColor Red
    exit 1
}
Write-Host ""

# Re-resolve Node.js path now that setup.ps1 has confirmed it (bundled or system)
$NodeExe = if (Test-Path $BundledNode) { $BundledNode } else { (Get-Command node.exe -ErrorAction SilentlyContinue).Source }

# ---------------------------------------------------------------------------
# Step 3: Scan the QR code (skipped automatically if already linked)
# ---------------------------------------------------------------------------
Write-Host "[Step 2 of 3] WhatsApp login..." -ForegroundColor Cyan

$authDir = Join-Path $ProjectDir '.wwebjs_auth'
if (Test-Path $authDir) {
    Write-Host "[OK] An existing WhatsApp session was found - skipping the QR scan." -ForegroundColor Green
} else {
    $qrOutFile = Join-Path $env:TEMP "whatsapp-archiver-qr-out-$([guid]::NewGuid()).log"
    $qrErrFile = Join-Path $env:TEMP "whatsapp-archiver-qr-err-$([guid]::NewGuid()).log"

    $proc = Start-Process -FilePath $NodeExe -ArgumentList 'index.js' -WorkingDirectory $ProjectDir `
        -NoNewWindow -PassThru `
        -RedirectStandardOutput $qrOutFile -RedirectStandardError $qrErrFile

    $DashboardPort = 3939
    $settingsFile = Join-Path $ProjectDir "settings.json"
    if (Test-Path $settingsFile) {
        try {
            $savedPort = (Get-Content $settingsFile -Raw | ConvertFrom-Json).DASHBOARD_PORT
            if ($savedPort) { $DashboardPort = $savedPort }
        } catch {
            # settings.json malformed - fall back to the default port
        }
    }

    Write-Host ""
    Write-Host "Scan this QR code with WhatsApp (Settings > Linked Devices > Link a Device)." -ForegroundColor Cyan
    Write-Host "Waiting for you to scan it (this will continue automatically)..." -ForegroundColor Cyan
    Write-Host ""

    # Give the dashboard server a moment to bind its port, then open it in the
    # user's default browser so they can scan the QR there instead of relying
    # on the ASCII QR printed to this console.
    Start-Sleep -Seconds 4
    try {
        Start-Process "http://localhost:$DashboardPort"
    } catch {
        Write-Host "[NOTE] Could not auto-open the browser - open http://localhost:$DashboardPort manually." -ForegroundColor Yellow
    }

    $linesShown = 0
    $ready = $false
    $timeoutAt = (Get-Date).AddMinutes(3)

    while (-not $ready -and (Get-Date) -lt $timeoutAt -and -not $proc.HasExited) {
        Start-Sleep -Milliseconds 500
        if (Test-Path $qrOutFile) {
            $allLines = @(Get-Content $qrOutFile -ErrorAction SilentlyContinue)
            if ($allLines.Count -gt $linesShown) {
                $allLines[$linesShown..($allLines.Count - 1)] | ForEach-Object { Write-Host $_ }
                $linesShown = $allLines.Count
            }
            if ($allLines -match 'WhatsApp client ready') {
                $ready = $true
            }
        }
    }

    if (-not $ready) {
        Write-Host ""
        Write-Host "[FAIL] Timed out waiting for the WhatsApp session to become ready (QR code may have expired)." -ForegroundColor Red
        if (Test-Path $qrErrFile) {
            Write-Host "--- error output ---" -ForegroundColor Yellow
            Get-Content $qrErrFile -Tail 20 -ErrorAction SilentlyContinue
        }
        # Tree-kill (not just Stop-Process) - this node process's child Chrome
        # process must die too, or it's left running and holding a lock on
        # .wwebjs_auth, which then breaks the very next launch attempt.
        if (-not $proc.HasExited) { taskkill /PID $proc.Id /T /F 2>$null | Out-Null }
        Remove-Item $qrOutFile, $qrErrFile -Force -ErrorAction SilentlyContinue
        Write-Host ""
        Write-Host "Re-run this installer to try again." -ForegroundColor Yellow
        exit 1
    }

    Write-Host ""
    Write-Host "[OK] WhatsApp session linked successfully." -ForegroundColor Green
    Start-Sleep -Seconds 2  # give the session a moment to finish writing to disk
    # Tree-kill (not just Stop-Process) - this node process's child Chrome
    # process must die too, or it's left running and holding a lock on
    # .wwebjs_auth, which then breaks the very next launch attempt.
    if (-not $proc.HasExited) { taskkill /PID $proc.Id /T /F 2>$null | Out-Null }
    Start-Sleep -Seconds 2  # let the OS release the profile lock before the scheduled task starts a fresh instance
    Remove-Item $qrOutFile, $qrErrFile -Force -ErrorAction SilentlyContinue
}
Write-Host ""

# ---------------------------------------------------------------------------
# Step 4: Register auto-start (delegates to install-autostart.ps1)
# ---------------------------------------------------------------------------
Write-Host "[Step 3 of 3] Registering auto-start..." -ForegroundColor Cyan
powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $ProjectDir 'install-autostart.ps1')
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] Auto-start registration failed - see the error above." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Installation complete!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "The WhatsApp Archiver is now running in the background and will:" -ForegroundColor White
Write-Host "  - Start automatically every time you log in to Windows" -ForegroundColor White
Write-Host "  - Restart itself automatically if it ever crashes" -ForegroundColor White
Write-Host ""
Write-Host "Check on it any time with: .\check-status.ps1" -ForegroundColor Cyan

}
finally {
    Write-Host ""
    Read-Host "Press Enter to close this window"
}
