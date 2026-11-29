@echo off
chcp 65001 >nul
rem "-Join" without a code: ask for it (paste the line printed by configure-remote -Export).
if /i "%~1"=="-Join" if "%~2"=="" (
  set /p "WCB_JOIN=Paste the join code (wcb1:...): "
  goto join
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0configure-remote.ps1" %*
pause
exit /b
:join
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0configure-remote.ps1" -Join "%WCB_JOIN%"
set "WCB_JOIN="
pause
