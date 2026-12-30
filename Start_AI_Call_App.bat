@echo off
title BhashaBridge AI - Founded by Kalidas
echo Starting BhashaBridge AI (Any Language to Speak AI)...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
node "%~dp0server.js"
pause
