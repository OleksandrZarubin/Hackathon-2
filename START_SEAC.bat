@echo off
rem SEAC launcher: double-click to start backend + frontend and open the Demo page.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0START_SEAC.ps1" %*
if errorlevel 1 pause
