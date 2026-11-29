$root = Split-Path $PSScriptRoot -Parent
$lhm = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Recurse -Depth 2 -Filter LibreHardwareMonitorLib.dll -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $lhm) { Write-Host '[sensors] LibreHardwareMonitor not found - run install\tools.ps1'; return }
$libDir = $lhm.DirectoryName

$script = "$root\scripts\sensors.ps1"
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`" -LibDir `"$libDir`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Highest
Register-ScheduledTask -TaskName 'devdesk-sensors' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Reads CPU/GPU/SSD temps via LibreHardwareMonitorLib for the devdesk dashboard' -Force | Out-Null

Get-Process LibreHardwareMonitor -ErrorAction SilentlyContinue | Stop-Process -Force
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object CommandLine -like '*scripts\sensors.ps1*' | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Start-ScheduledTask -TaskName 'devdesk-sensors'
Write-Host '[sensors] devdesk-sensors running (elevated, no network port)'
