@echo off
title Publish Update to shutdownmaster (GitHub Pages)
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\publish.ps1"
echo.
echo Press any key to close...
pause >nul
