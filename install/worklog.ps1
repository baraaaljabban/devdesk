$log = Join-Path $env:LOCALAPPDATA 'devdesk\worklog.csv'
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null

$user = "$env:USERDOMAIN\$env:USERNAME"
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 1) -MultipleInstances Parallel
$class = Get-CimClass -Namespace Root/Microsoft/Windows/TaskScheduler -ClassName MSFT_TaskSessionStateChangeTrigger

function New-SessionTrigger([int]$state) {
    New-CimInstance -CimClass $class -ClientOnly -Property @{ StateChange = $state; UserId = $user; Enabled = $true }
}

foreach ($kind in 'lock', 'unlock') {
    $cmd = "Add-Content -LiteralPath '$log' -Value ((Get-Date).ToUniversalTime().ToString('o') + ',$kind')"
    $action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -NonInteractive -Command `"$cmd`""
    $triggers = if ($kind -eq 'lock') { @(New-SessionTrigger 7) } else { @((New-SessionTrigger 8), (New-ScheduledTaskTrigger -AtLogOn -User $user)) }
    Register-ScheduledTask -TaskName "devdesk-worklog-$kind" -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Description "Records workstation $kind for devdesk work hours" -Force | Out-Null
}
Write-Host '[worklog] lock/unlock tracking tasks registered'
