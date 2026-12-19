@echo off
setlocal
title Play Roofline
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Roofline needs Node.js 18 or newer. Install it from https://nodejs.org/ and open this launcher again.
  pause
  exit /b 1
)
node.exe "%~dp0tools\serve.cjs" --open
if errorlevel 1 (
  echo Roofline could not start. Read the error above.
  pause
  exit /b 1
)
exit /b 0
