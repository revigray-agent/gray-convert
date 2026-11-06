@echo off
chcp 65001 >nul
title GRAY Convert - opdatering
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0drift\opdater.ps1"
echo.
pause
