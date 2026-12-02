$root = Split-Path $PSScriptRoot -Parent
$node = (Get-Command node -ErrorAction Stop).Source
$user = "$env:USERDOMAIN\$env:USERNAME"

$oldVbs = Join-Path ([Environment]::GetFolderPath('Startup')) 'devdesk-dashboard.vbs'
if (Test-Path $oldVbs) { Remove-Item $oldVbs -Force }

$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$node`" `"$root\dashboard\server.js`"" -WorkingDirectory "$root\dashboard"
$class = Get-CimClass -Namespace Root/Microsoft/Windows/TaskScheduler -ClassName MSFT_TaskSessionStateChangeTrigger
$triggers = @(
    (New-ScheduledTaskTrigger -AtLogOn -User $user),
    (New-CimInstance -CimClass $class -ClientOnly -Property @{ StateChange = 8; UserId = $user; Enabled = $true }),
    (New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Minutes 5))
)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'devdesk-dashboard' -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Description 'devdesk dashboard server on localhost:4317 (re-checked every 5 min and on unlock)' -Force | Out-Null

$up = $false
try { $up = (Invoke-RestMethod http://127.0.0.1:4317/health -TimeoutSec 2).ok } catch {}
if (-not $up) { Start-ScheduledTask -TaskName 'devdesk-dashboard'; Start-Sleep -Seconds 3 }
Write-Host "[dashboard] task devdesk-dashboard registered; running: $((Invoke-RestMethod http://127.0.0.1:4317/health -TimeoutSec 5).ok)"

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
