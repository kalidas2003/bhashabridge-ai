@echo off
title BhashaBridge AI - Live Call Translator
echo Starting BhashaBridge AI server...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
node "%~dp0server.js"
pause
