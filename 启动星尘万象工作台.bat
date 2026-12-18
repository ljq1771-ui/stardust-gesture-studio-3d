@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 星尘万象 · 3D 手势粒子桌面工作台

echo 正在启动【星尘万象 · 3D 手势粒子桌面工作台】...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5178 ^| findstr LISTENING') do (
  taskkill /F /PID %%a >nul 2>nul
)
start "StardustViteServer" /MIN cmd /c "npm.cmd run dev -- --host 127.0.0.1 --port 5178 --strictPort"
timeout /t 3 /nobreak >nul

set "PROFILE_DIR=%TEMP%\stardust-studio-app-profile"
where chrome >nul 2>nul
if %errorlevel%==0 (
  start /wait "" chrome --app=http://127.0.0.1:5178 --window-size=1440,900 --user-data-dir="%PROFILE_DIR%"
) else (
  start /wait "" msedge --app=http://127.0.0.1:5178 --window-size=1440,900 --user-data-dir="%PROFILE_DIR%"
)

echo 检测到窗口已关闭，正在自动清理后台服务...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5178 ^| findstr LISTENING') do (
  taskkill /F /PID %%a >nul 2>nul
)
exit
