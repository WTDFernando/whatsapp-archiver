# WhatsApp Archiver - Remove Auto-Start
# No admin rights needed - the task runs as your own account.
# Removes the scheduled task and stops any running instance. Does NOT delete
# your data (Downloads/, archive.db, MessageLog.xlsx, .wwebjs_auth session).

$TaskName = "WhatsAppArchiver"

Write-Host "Removing auto-start for WhatsApp Archiver..." -ForegroundColor Cyan

$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "[OK] Scheduled task '$TaskName' removed." -ForegroundColor Green
} else {
    Write-Host "No scheduled task named '$TaskName' found." -ForegroundColor Yellow
}

# Tree-kill (not just Stop-Process) so the node process's Chrome child
# process dies too, instead of being left running as an orphan.
Get-Process node -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -like "*whatsapp-archiver*" -or $_.Path -like "*$PSScriptRoot*" } |
    ForEach-Object { taskkill /PID $_.Id /T /F 2>$null | Out-Null }

Write-Host "[OK] Done. Your data (Downloads, database, Excel file, WhatsApp session) was left untouched." -ForegroundColor Green
