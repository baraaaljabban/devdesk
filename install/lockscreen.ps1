param([string]$BackupDir)

$root = Split-Path $PSScriptRoot -Parent
$key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\PersonalizationCSP'
if ($BackupDir) {
    New-Item -ItemType Directory -Force $BackupDir | Out-Null
    $existing = Get-ItemProperty $key -ErrorAction SilentlyContinue | Select-Object LockScreenImagePath, LockScreenImageUrl, LockScreenImageStatus
    $existing | ConvertTo-Json | Set-Content (Join-Path $BackupDir 'lockscreen-csp.json')
}

$user = "$env:USERDOMAIN\$env:USERNAME"
$script = "$root\scripts\Update-LockScreen.ps1"
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""
$class = Get-CimClass -Namespace Root/Microsoft/Windows/TaskScheduler -ClassName MSFT_TaskSessionStateChangeTrigger
$onLock = New-CimInstance -CimClass $class -ClientOnly -Property @{ StateChange = 7; UserId = $user; Enabled = $true }
$every = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Minutes 10)
$atLogon = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 2) -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
Register-ScheduledTask -TaskName 'devdesk-lockscreen' -Action $action -Trigger @($onLock, $every, $atLogon) -Settings $settings -Principal $principal -Description 'Renders the devdesk lock screen image and applies it' -Force | Out-Null
Start-ScheduledTask -TaskName 'devdesk-lockscreen'
Write-Host '[lockscreen] devdesk-lockscreen task registered (on lock, every 10 min, at logon). Undo: scripts\Restore-LockScreen.ps1'
