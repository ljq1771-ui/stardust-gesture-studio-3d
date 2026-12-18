@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 星尘万象 · 3D 手势粒子桌面工作台

echo ========================================================
echo   正在启动【星尘万象 · 3D 手势粒子桌面工作台】...
echo ========================================================

for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5178 ^| findstr LISTENING') do (
  taskkill /F /PID %%a >nul 2>nul
)

start "StardustViteServer" /MIN cmd /c "npm.cmd run dev -- --host 127.0.0.1 --port 5178 --strictPort"

echo 正在等待本地服务就绪...
set /a WAIT_COUNT=0
:WAIT_PORT
netstat -ano | findstr :5178 | findstr LISTENING >nul
if %errorlevel%==0 goto PORT_READY
set /a WAIT_COUNT+=1
if %WAIT_COUNT% GEQ 20 (
  echo [错误] 本地服务启动超时，请检查 Node.js / npm 是否正常。
  pause
  exit /b 1
)
timeout /t 1 /nobreak >nul
goto WAIT_PORT

:PORT_READY
set "BROWSER_EXE="
if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER_EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

set "PROFILE_DIR=%TEMP%\stardust-studio-app-profile"

if defined BROWSER_EXE (
  echo 已定位浏览器: "%BROWSER_EXE%"
  echo 正在打开桌面工作台窗口（关闭窗口即自动结束服务）...
  start /wait "" "%BROWSER_EXE%" --app=http://127.0.0.1:5178 --window-size=1440,900 --user-data-dir="%PROFILE_DIR%"
  echo 检测到窗口已关闭，正在自动清理后台服务...
  for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5178 ^| findstr LISTENING') do (
    taskkill /F /PID %%a >nul 2>nul
  )
  exit /b 0
) else (
  echo 未检测到标准 Chrome/Edge 路径，将使用系统默认浏览器打开...
  start "" "http://127.0.0.1:5178"
  echo 按任意键停止本地服务并退出...
  pause >nul
  for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5178 ^| findstr LISTENING') do (
    taskkill /F /PID %%a >nul 2>nul
  )
  exit /b 0
)
