# WhatsApp Archiver - Status Check
# Run this any time to see whether the archiver is healthy.

Set-Location -Path $PSScriptRoot
$TaskName = "WhatsAppArchiver"

$BundledNode = Join-Path $PSScriptRoot 'vendor\node\node.exe'
$NodeExe = if (Test-Path $BundledNode) { $BundledNode } else { (Get-Command node.exe -ErrorAction SilentlyContinue).Source }

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "WhatsApp Archiver - Status Check" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# 1. Scheduled task status
$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($task) {
    $info = Get-ScheduledTaskInfo -TaskName $TaskName
    Write-Host "[Auto-start task]" -ForegroundColor Yellow
    Write-Host "  State: $($task.State)"
    Write-Host "  Last run: $($info.LastRunTime)   Result: $($info.LastTaskResult) (0 = OK)"
    Write-Host "  Next run: $($info.NextRunTime)"
} else {
    Write-Host "[Auto-start task] NOT installed. Run install-autostart.ps1 to set it up." -ForegroundColor Yellow
}
Write-Host ""

# 2. Is node.exe actually running?
$nodeProcs = Get-Process node -ErrorAction SilentlyContinue
if ($nodeProcs) {
    Write-Host "[Process] node.exe is running (PID(s): $($nodeProcs.Id -join ', '))" -ForegroundColor Green
} else {
    Write-Host "[Process] node.exe is NOT running." -ForegroundColor Red
}
Write-Host ""

# 3. Excel file lock check
$excelFile = Join-Path $PSScriptRoot 'MessageLog.xlsx'
if (Test-Path $excelFile) {
    try {
        $f = [System.IO.File]::Open($excelFile, 'Open', 'ReadWrite', 'None')
        $f.Close()
        Write-Host "[MessageLog.xlsx] OK - not locked." -ForegroundColor Green
    } catch {
        Write-Host "[MessageLog.xlsx] LOCKED - likely open in Excel. Close it so exports can complete." -ForegroundColor Red
    }
} else {
    Write-Host "[MessageLog.xlsx] Not created yet (no messages archived, or first export hasn't run)." -ForegroundColor Yellow
}
Write-Host ""

# 4. Database row count
if (Test-Path (Join-Path $PSScriptRoot 'archive.db')) {
    if ($NodeExe) {
        try {
            $count = & $NodeExe -e "const s=require('./messageStore'); console.log(s.getAllMessages().length); s.close();" 2>$null
            Write-Host "[Database] $count messages archived so far." -ForegroundColor Green
        } catch {
            Write-Host "[Database] Could not read archive.db." -ForegroundColor Yellow
        }
    } else {
        Write-Host "[Database] archive.db exists, but no Node.js found to read it (no vendor\node, none on PATH)." -ForegroundColor Yellow
    }
} else {
    Write-Host "[Database] archive.db not created yet." -ForegroundColor Yellow
}
Write-Host ""

# 5. Recent log tail
$logsDir = Join-Path $PSScriptRoot 'logs'
$todayLog = Join-Path $logsDir ("archiver-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))
if (Test-Path $todayLog) {
    Write-Host "[Recent log output] ($todayLog)" -ForegroundColor Yellow
    Get-Content $todayLog -Tail 15
} else {
    Write-Host "[Recent log output] No log file for today yet." -ForegroundColor Yellow
}
