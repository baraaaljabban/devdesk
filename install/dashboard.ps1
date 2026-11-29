$root = Split-Path $PSScriptRoot -Parent
$node = (Get-Command node -ErrorAction Stop).Source
$startup = [Environment]::GetFolderPath('Startup')
$vbs = Join-Path $startup 'devdesk-dashboard.vbs'

@"
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "$root\dashboard"
sh.Run """$node"" ""$root\dashboard\server.js""", 0, False
"@ | Set-Content $vbs -Encoding ASCII
Write-Host "[dashboard] autostart: $vbs"

$up = $false
try { $up = (Invoke-RestMethod http://localhost:4317/health -TimeoutSec 2).ok } catch {}
if (-not $up) {
    Start-Process wscript.exe -ArgumentList "`"$vbs`""
    Start-Sleep -Seconds 2
}
Write-Host "[dashboard] running: $((Invoke-RestMethod http://localhost:4317/health -TimeoutSec 5).ok)"

$lively = @(
    "$env:ProgramFiles\Lively Wallpaper\Lively.exe",
    "$env:LOCALAPPDATA\Programs\Lively Wallpaper\Lively.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $lively) { Write-Host '[lively] Lively.exe not found'; return }
if (-not (Get-Process Lively -ErrorAction SilentlyContinue)) {
    Start-Process $lively
    Start-Sleep -Seconds 8
}
$lib = "$env:LOCALAPPDATA\Lively Wallpaper\Library\wallpapers\devdesk"
New-Item -ItemType Directory -Force $lib | Out-Null
Copy-Item "$root\dashboard\lively\*" $lib -Force
& $lively setwp --file "$lib\index.html"
Write-Host "[lively] wallpaper set (exit $LASTEXITCODE)"
