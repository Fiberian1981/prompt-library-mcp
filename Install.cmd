@echo off
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\local.ps1" %*
set "install_result=%ERRORLEVEL%"
pause
exit /b %install_result%
