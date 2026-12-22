# WhatsApp Archiver - Install Auto-Start
# No admin rights needed - this task runs as your own account (AtLogOn,
# Interactive), which Windows lets any user register for themselves.
#
# Registers a Windows Scheduled Task that:
#   - Starts the archiver automatically when you log in to Windows
#   - Restarts it automatically if it ever crashes
#   - Runs silently in the background (no visible console window)
#
# Runs as the CURRENT interactive user (not SYSTEM) so the dashboard's "Open
# Downloads Folder" / "Open Excel Sheet" buttons can actually open a File
# Explorer window on your desktop - a SYSTEM-level background service runs in
# an isolated Windows session that can never show a window to a logged-in
# user, so this trade-off (start at login, not at boot before anyone logs in)
# is what makes those buttons work at all.
#
# The archiver includes a built-in web dashboard (see the URL printed at the
# end of this script) where the QR code can be scanned from a browser - so
# it's fine to install auto-start BEFORE linking a WhatsApp account; the next
# login will just show the QR on the dashboard instead of running headless.

$ErrorActionPreference = 'Stop'
$ProjectDir = $PSScriptRoot
$TaskName = "WhatsAppArchiver"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "WhatsApp Archiver - Install Auto-Start" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Test-Path (Join-Path $ProjectDir ".wwebjs_auth"))) {
    Write-Host "[NOTE] No WhatsApp session found yet - that's fine." -ForegroundColor Yellow
    Write-Host "       Open the dashboard URL printed below after this finishes and scan the QR code shown there." -ForegroundColor Yellow
    Write-Host ""
}

$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Existing '$TaskName' task found - replacing it..." -ForegroundColor Yellow
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    try {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction Stop
    } catch {
        # An older install of this app registered the task while elevated
        # (e.g. a previous version that ran it as SYSTEM) - only a task
        # created that way needs admin rights to remove, even though a
        # normal user can freely create/replace their OWN tasks. Elevate
        # just for this one cleanup step rather than requiring the whole
        # installer to run as Administrator.
        Write-Host "[NOTE] Removing the existing task needs one-time admin approval (it was created by an older version) - a Windows permission prompt will appear." -ForegroundColor Yellow
        $proc = Start-Process -FilePath 'powershell.exe' `
            -ArgumentList @('-NoProfile', '-Command', "Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false") `
            -Verb RunAs -PassThru -Wait
        if ($proc.ExitCode -ne 0 -or (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue)) {
            Write-Host "[FAIL] Could not remove the existing '$TaskName' task. Run uninstall-autostart.ps1 as Administrator once, then re-run this script." -ForegroundColor Red
            exit 1
        }
    }
}

$action = New-ScheduledTaskAction -Execute "powershell.exe" `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ProjectDir\run-archiver.ps1`"" `
    -WorkingDirectory $ProjectDir

$CurrentUser = "$env:USERDOMAIN\$env:USERNAME"

$trigger = New-ScheduledTaskTrigger -AtLogOn -User $CurrentUser

$principal = New-ScheduledTaskPrincipal -UserId $CurrentUser -LogonType Interactive -RunLevel Limited

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RestartCount 999 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $TaskName `
    -Action $action -Trigger $trigger -Principal $principal -Settings $settings `
    -Description "Runs the WhatsApp Archiver bot in the background. Starts when $CurrentUser logs in and restarts automatically if it crashes." `
    -Force | Out-Null

Write-Host "[OK] Scheduled task '$TaskName' registered (runs as $CurrentUser)." -ForegroundColor Green

Start-ScheduledTask -TaskName $TaskName
Start-Sleep -Seconds 3

$info = Get-ScheduledTaskInfo -TaskName $TaskName
Write-Host "[OK] Task started (last run result: $($info.LastTaskResult))." -ForegroundColor Green
Write-Host ""
Write-Host "The archiver will now:" -ForegroundColor Cyan
Write-Host "  - Start automatically every time you log in to Windows" -ForegroundColor White
Write-Host "  - Restart itself automatically if it ever crashes" -ForegroundColor White
Write-Host "  - Run silently in the background - no visible console window" -ForegroundColor White
Write-Host "  - Be able to open Explorer windows on your desktop (Open Downloads/Excel buttons)" -ForegroundColor White
Write-Host ""
Write-Host "Logs are written to: $ProjectDir\logs\" -ForegroundColor Cyan
Write-Host "To check status any time, run: .\check-status.ps1" -ForegroundColor Cyan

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
Write-Host "Open http://localhost:$DashboardPort in your browser to view the dashboard and (if needed) scan the QR code." -ForegroundColor Cyan
