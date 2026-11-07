@echo off
setlocal
chcp 65001 >nul
title GRAY Convert
cd /d "%~dp0"
where node >nul 2>&1 || (echo FEJL: Node.js findes ikke. Installer Node.js 22.13 eller nyere. & pause & exit /b 1)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" || (echo FEJL: Node.js er for gammel. GRAY Convert kraever 22.13 eller nyere. & pause & exit /b 1)
if not exist "node_modules\playwright-core\package.json" (
  echo Installerer pakker foerste gang ...
  call npm ci --omit=dev || (echo FEJL: Pakkerne kunne ikke installeres. & pause & exit /b 1)
)
rem v0.8.2: Convert startes uden vindue (src\start.mjs). Log: logs\convert.log. Stop under Programindstillinger.
node src\start.mjs
if errorlevel 1 (echo. & pause & exit /b 1)
start "" "http://localhost:3071"
