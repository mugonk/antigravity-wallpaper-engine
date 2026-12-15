@echo off
chcp 65001 >nul
setlocal

set "SCRIPT_DIR=%~dp0"
set "AGY_EXE=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
set "ZH_PATCH=%USERPROFILE%\.gemini\config\plugins\antigravity-zh-cn\scripts\patch-asar.mjs"
set "ZH_SYNC=%USERPROFILE%\.gemini\config\plugins\antigravity-zh-cn\scripts\sync-shortcuts.ps1"

echo [1/4] 正在关闭运行中的 Antigravity 进程...
taskkill /IM Antigravity.exe /F >nul 2>&1
timeout /t 2 /nobreak >nul

echo [2/4] 正在应用插件引导钩子（汉化 + 壁纸安全共存）...
if exist "%ZH_PATCH%" (
    node "%ZH_PATCH%"
)
node "%SCRIPT_DIR%patch-asar.mjs"
if errorlevel 1 (
    echo [错误] 注入 app.asar 失败，请确认 Antigravity 已完全退出后重试。
    pause
    exit /b 1
)

echo [3/4] 正在同步免更新丢失智能快捷方式...
if exist "%ZH_SYNC%" (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%ZH_SYNC%" >nul 2>&1
)

echo [4/4] 正在重新启动 Antigravity...
if exist "%AGY_EXE%" (
    start "" "%AGY_EXE%"
    echo [完成] 已启动 Antigravity！按 Ctrl+Alt+W 或点击右上角按钮即可打开壁纸面板。
) else (
    echo [提示] 未在默认路径找到 Antigravity.exe，请手动打开 Antigravity。
)
timeout /t 2 /nobreak >nul
endlocal
