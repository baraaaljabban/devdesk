$ErrorActionPreference = 'SilentlyContinue'
$state = Join-Path $env:LOCALAPPDATA 'devdesk\desk.json'
New-Item -ItemType Directory -Force (Split-Path $state) | Out-Null
'{"off":false}' | Set-Content $state -Encoding ASCII

function Test-Dashboard { try { (Invoke-RestMethod 'http://127.0.0.1:4317/health' -TimeoutSec 2).ok } catch { $false } }

if (-not (Test-Dashboard)) { Start-ScheduledTask -TaskName 'devdesk-dashboard' }
if (-not (Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object CommandLine -like '*scripts\sensors.ps1*')) { Start-ScheduledTask -TaskName 'devdesk-sensors' }
for ($i = 0; $i -lt 20 -and -not (Test-Dashboard); $i++) { Start-Sleep -Milliseconds 500 }

$lively = @("$env:ProgramFiles\Lively Wallpaper\Lively.exe", "$env:LOCALAPPDATA\Programs\Lively Wallpaper\Lively.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $lively) { exit 1 }
if (-not (Get-Process Lively -ErrorAction SilentlyContinue)) {
    Start-Process explorer.exe -ArgumentList "`"$lively`""
    for ($i = 0; $i -lt 30 -and -not (Get-Process Lively -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
    Start-Sleep 4
}
$lib = Join-Path $env:LOCALAPPDATA 'Lively Wallpaper\Library\wallpapers\devdesk'
& $lively setwp --file (Join-Path $lib 'index.html')
