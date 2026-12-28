param(
    [switch]$Silent
)

$ErrorActionPreference = "Stop"

$pluginRoot = Split-Path -Parent $PSScriptRoot
$patchScript = Join-Path $pluginRoot "scripts\patch-asar.mjs"
$syncScript = Join-Path $pluginRoot "scripts\sync-shortcuts.ps1"
$vbsLauncher = Join-Path $pluginRoot "scripts\launch-antigravity.vbs"
$zhVbsLauncher = Join-Path $env:USERPROFILE ".gemini\config\plugins\antigravity-zh-cn\scripts\launch-antigravity.vbs"
$taskName = "Antigravity-WE-AutoGuard"

# 1. Sync Desktop / Start Menu / Taskbar shortcuts to this plugin's smart auto-heal launcher
$synced = "[]"
if (Test-Path $syncScript) {
    try {
        $synced = powershell -NoProfile -ExecutionPolicy Bypass -File $syncScript
    } catch {}
}

# 2. If antigravity-zh-cn smart launcher is also present, keep it coexistence-synced too
$coexistLauncherUpdated = $false
if (Test-Path $zhVbsLauncher) {
    try {
        Copy-Item -Path $vbsLauncher -Destination $zhVbsLauncher -Force
        $coexistLauncherUpdated = $true
    } catch {}
}

# 3. Register Windows Logon Scheduled Task (auto-heals hook & shortcuts after official updates)
$taskRegistered = $false
try {
    $psExe = (Get-Command powershell -ErrorAction Stop).Source
    $nodeExe = (Get-Command node -ErrorAction Stop).Source
    $taskCmd = "& `"$nodeExe`" `"$patchScript`" --quiet; & `"$syncScript`" | Out-Null"
    $action = New-ScheduledTaskAction -Execute $psExe -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command `"$taskCmd`""
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -Hidden -ExecutionTimeLimit (New-TimeSpan -Minutes 1)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Description "Ensure Antigravity Wallpaper Engine hook & smart shortcuts survive official updates" -Force | Out-Null
    $taskRegistered = $true
} catch {
    try {
        $tr = "node `"$patchScript`" --quiet"
        schtasks /Create /TN $taskName /TR $tr /SC ONLOGON /F | Out-Null
        if ($LASTEXITCODE -eq 0) { $taskRegistered = $true }
    } catch {}
}

# 4. Attempt immediate coexistence-safe ASAR patch
$patchNow = $false
try {
    node $patchScript --quiet
    if ($LASTEXITCODE -eq 0) { $patchNow = $true }
} catch {}

if (-not $Silent) {
    Write-Host "[OK] Antigravity 壁纸引擎守护已配置完成（独立自愈，且与汉化插件安全共存）！" -ForegroundColor Green
    Write-Host "     - 智能自愈快捷方式已同步：$synced"
    Write-Host "     - 汉化共存启动器联动：$(if ($coexistLauncherUpdated) { '已联动' } else { '独立运行' })"
    Write-Host "     - 开机登录自动守护（$taskName）：$(if ($taskRegistered) { '已注册' } else { '由智能启动器 + 自动更新守护负责' })"
    if ($patchNow) {
        Write-Host "     - app.asar 已注入独立 1 行引导钩子，重启 Antigravity 立即生效！" -ForegroundColor Cyan
    } else {
        Write-Host "     - 当前 Antigravity 正在运行并占用 app.asar：请完全退出后通过桌面/开始菜单图标重新打开，或直接双击 scripts\应用壁纸插件并重启.cmd。" -ForegroundColor Yellow
    }
}
