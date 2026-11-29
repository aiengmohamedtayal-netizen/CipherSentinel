@echo off
setlocal
cd /d "%~dp0"
title CipherSentinel - Dev Server

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH. Please install Node.js 18.18 or newer.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Installing dependencies...
    call npm.cmd install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

echo Starting CipherSentinel at http://127.0.0.1:3000 ...
echo Keep this window open while using the app. Press Ctrl+C to stop.
echo.

start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:3000"
call npm.cmd run dev

if errorlevel 1 (
    echo.
    echo [ERROR] Server stopped with an error.
    pause
)
