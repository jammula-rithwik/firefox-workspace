@echo off
rem Double-click me, then click Yes on the Windows prompt.
echo Asking Windows for permission (click Yes)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Start-Process powershell -Verb RunAs -ErrorAction Stop -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File \"%~dp0uninstall.ps1\"' } catch { Write-Host 'Windows permission was not given, so nothing was changed.' -ForegroundColor Red; exit 1 }"
if errorlevel 1 pause
