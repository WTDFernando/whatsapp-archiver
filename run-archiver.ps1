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
& $nodeExe (Join-Path $PSScriptRoot 'index.js') 2>&1 | Out-File -FilePath $logFile -Append -Encoding utf8
$exitCode = $LASTEXITCODE

"[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] ---- Process exited with code $exitCode ----" | Out-File -FilePath $logFile -Append -Encoding utf8
exit $exitCode
