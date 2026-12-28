param(
    [switch]$RestoreOriginal
)

$ErrorActionPreference = "SilentlyContinue"
$shell = New-Object -ComObject WScript.Shell
$agyExe = Join-Path $env:LOCALAPPDATA "Programs\antigravity\Antigravity.exe"
$weVbsPath = Join-Path $PSScriptRoot "launch-antigravity.vbs"
$zhVbsPath = Join-Path $env:USERPROFILE ".gemini\config\plugins\antigravity-zh-cn\scripts\launch-antigravity.vbs"
$wscriptExe = Join-Path $env:SystemRoot "System32\wscript.exe"

$desktopActual = [Environment]::GetFolderPath("Desktop")
$rawPaths = @(
    (Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\Antigravity.lnk"),
    (Join-Path $env:USERPROFILE "Desktop\Antigravity.lnk"),
    (Join-Path $env:APPDATA "Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\Antigravity.lnk")
)
if (-not [string]::IsNullOrWhiteSpace($desktopActual)) {
    $rawPaths += (Join-Path $desktopActual "Antigravity.lnk")
}

$seen = @{}
$shortcutPaths = @()
foreach ($p in $rawPaths) {
    if ([string]::IsNullOrWhiteSpace($p)) { continue }
    $norm = $p.ToLowerInvariant()
    if (-not $seen.ContainsKey($norm)) {
        $seen[$norm] = $true
        $shortcutPaths += $p
    }
}

$updated = @()
foreach ($p in $shortcutPaths) {
    if (Test-Path $p) {
        $sc = $shell.CreateShortcut($p)
        if ($RestoreOriginal) {
            if (Test-Path $zhVbsPath) {
                $sc.TargetPath = $wscriptExe
                $sc.Arguments = "`"$zhVbsPath`""
            } else {
                $sc.TargetPath = $agyExe
                $sc.Arguments = ""
            }
            $sc.WorkingDirectory = Split-Path $agyExe -Parent
            $sc.IconLocation = "$agyExe,0"
        } else {
            $sc.TargetPath = $wscriptExe
            $sc.Arguments = "`"$weVbsPath`""
            $sc.WorkingDirectory = Split-Path $agyExe -Parent
            $sc.IconLocation = "$agyExe,0"
        }
        $sc.Save()
        $updated += $p
    }
}

Write-Output ($updated | ConvertTo-Json -Compress)
