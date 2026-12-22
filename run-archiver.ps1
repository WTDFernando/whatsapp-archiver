# Wrapper used by the "WhatsAppArchiver" scheduled task.
# Redirects console output to a dated log file and cleans up old logs.
# You normally don't need to run this manually - use install-autostart.ps1 instead.

$ErrorActionPreference = 'Continue'
Set-Location -Path $PSScriptRoot

$logsDir = Join-Path $PSScriptRoot 'logs'
if (-not (Test-Path $logsDir)) {
    New-Item -ItemType Directory -Path $logsDir | Out-Null
}

# Keep 30 days of logs
Get-ChildItem -Path $logsDir -Filter 'archiver-*.log' -ErrorAction SilentlyContinue |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } |
    Remove-Item -Force -ErrorAction SilentlyContinue

$logFile = Join-Path $logsDir ("archiver-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))

"[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] ---- Starting WhatsApp Archiver ----" | Out-File -FilePath $logFile -Append -Encoding utf8

$BundledNode = Join-Path $PSScriptRoot 'vendor\node\node.exe'
$nodeExe = if (Test-Path $BundledNode) { $BundledNode } else { (Get-Command node.exe -ErrorAction SilentlyContinue).Source }
if (-not $nodeExe) {
    "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] ERROR: node.exe not found (no vendor\node bundled copy and none on PATH)." | Out-File -FilePath $logFile -Append -Encoding utf8
    exit 1
}

# Chromium's cache location is pinned project-relatively via .puppeteerrc.cjs
# (its default lives under the current user's profile, which would differ if
# a different account ever runs this scheduled task).
#
# Piped through Out-File (rather than the native *>> redirection operator)
# so the whole log file stays in one consistent UTF-8 encoding - Windows
# PowerShell 5.1's *>> redirects a native executable's streams using the
# console's own encoding (often UTF-16LE), which otherwise mixes with the
# UTF-8 lines this script writes itself and produces a garbled/unreadable
# file when opened in anything that assumes a single encoding.
#
# If the app crashes it is started again here: Task Scheduler's own restart
# setting does not react to a program exiting with an error code. The wait
# grows from 10 seconds to 5 minutes if it keeps crashing soon after starting.
$delay = 10
while ($true) {
    $startedAt = Get-Date
    & $nodeExe (Join-Path $PSScriptRoot 'index.js') 2>&1 | Out-File -FilePath $logFile -Append -Encoding utf8
    $exitCode = $LASTEXITCODE

    $logFile = Join-Path $logsDir ("archiver-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))
    "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] ---- Process exited with code $exitCode ----" | Out-File -FilePath $logFile -Append -Encoding utf8
    if ($exitCode -eq 0) { exit 0 } # closed normally

    # A Chrome left behind by the crash would lock the saved WhatsApp login.
    # Only this app's own copy of Chrome is closed, never the user's browser.
    $ownChrome = (Join-Path $PSScriptRoot 'vendor\puppeteer-cache') + '\'
    Get-Process -Name chrome -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -and $_.Path.StartsWith($ownChrome, [StringComparison]::OrdinalIgnoreCase) } |
        Stop-Process -Force -ErrorAction SilentlyContinue

    if (((Get-Date) - $startedAt).TotalMinutes -ge 10) { $delay = 10 }
    Start-Sleep -Seconds $delay
    $delay = [Math]::Min($delay * 2, 300)

    $logFile = Join-Path $logsDir ("archiver-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))
    "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] ---- Restarting WhatsApp Archiver after a crash ----" | Out-File -FilePath $logFile -Append -Encoding utf8
}
