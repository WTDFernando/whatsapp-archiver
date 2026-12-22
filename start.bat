@echo off
REM WhatsApp Archiver - Start Script (Batch version)
REM Double-click this file to start the archiver

echo ========================================
echo WhatsApp Archiver - Starting...
echo ========================================
echo.

REM Check if node_modules exist
if not exist node_modules (
    echo Installing npm packages...
    call npm install
    echo.
)

REM Start the application
echo Starting application...
echo Press Ctrl+C to stop
echo.

node index.js

if errorlevel 1 (
    echo.
    echo Application exited with an error.
    echo Check the messages above for details.
    pause
) else (
    echo.
    echo Application stopped gracefully.
)
