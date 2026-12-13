@echo off
rem SEAC one-time setup (dependencies + production build).
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0SETUP_SEAC.ps1"
pause
