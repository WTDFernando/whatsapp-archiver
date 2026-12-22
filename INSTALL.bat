@echo off
REM WhatsApp Archiver - double-click this to install everything.
REM See DEPLOYMENT.md for details on what this does.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-WhatsAppArchiver.ps1"

echo.
echo Press any key to close this window...
pause >nul
