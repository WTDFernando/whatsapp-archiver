# WhatsApp Archiver - Start Script
# Run this to start the archiver application

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "WhatsApp Archiver - Starting..." -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Check Node.js
Write-Host "Checking Node.js installation..." -ForegroundColor Yellow
$nodeVersion = node --version
Write-Host "✓ Node.js $nodeVersion installed" -ForegroundColor Green
Write-Host ""

# Check npm packages
Write-Host "Checking npm packages..." -ForegroundColor Yellow
$missingPackages = $false
$requiredPackages = @("better-sqlite3", "exceljs", "node-cron", "qrcode-terminal", "whatsapp-web.js")

foreach ($pkg in $requiredPackages) {
    if (Test-Path "node_modules\$pkg") {
        Write-Host "✓ $pkg" -ForegroundColor Green
    } else {
        Write-Host "✗ $pkg - MISSING" -ForegroundColor Red
        $missingPackages = $true
    }
}

if ($missingPackages) {
    Write-Host ""
    Write-Host "Installing missing packages..." -ForegroundColor Yellow
    npm install
    Write-Host ""
}

# Check for existing session
if (Test-Path ".wwebjs_auth") {
    Write-Host "✓ Existing WhatsApp session found" -ForegroundColor Green
    Write-Host ""
} else {
    Write-Host "ℹ No existing session - you'll need to scan a QR code on first run" -ForegroundColor Cyan
    Write-Host ""
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Starting application..." -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Press Ctrl+C to stop" -ForegroundColor Yellow
Write-Host ""

# Start the application
node index.js

# If application stops, show exit code
$exitCode = $LASTEXITCODE
if ($exitCode -ne 0) {
    Write-Host ""
    Write-Host "Application exited with code: $exitCode" -ForegroundColor Red
    Write-Host "Check the messages above for errors." -ForegroundColor Yellow
} else {
    Write-Host ""
    Write-Host "Application stopped gracefully." -ForegroundColor Green
}
