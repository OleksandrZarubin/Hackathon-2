@echo off
rem SEAC: stop the servers started by START_SEAC.bat.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0STOP_SEAC.ps1"
timeout /t 3 >nul
