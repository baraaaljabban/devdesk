$root = Split-Path $PSScriptRoot -Parent
$script = "$root\scripts\Tidy-Desktop.ps1"
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""
$triggers = @(
    (New-ScheduledTaskTrigger -Daily -At 1:00pm),
    (New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME")
)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName 'devdesk-tidy' -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Description 'Move files older than 1 day from Desktop into Documents\Desktop Inbox' -Force | Out-Null
Write-Host '[tidy] scheduled task devdesk-tidy registered (daily 13:00 + at logon)'
