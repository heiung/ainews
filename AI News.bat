@echo off
setlocal
if exist "%LOCALAPPDATA%\AINews\AINewsLauncher.vbs" (
  start "" wscript.exe "%LOCALAPPDATA%\AINews\AINewsLauncher.vbs"
  exit /b 0
)
start "" wscript.exe "%~dp0AI News.vbs"
exit /b 0
