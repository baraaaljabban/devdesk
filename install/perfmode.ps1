$root = Split-Path $PSScriptRoot -Parent
if (-not (Get-CimClass -Namespace root/wmi -ClassName AsusAtkWmi_WMNB -ErrorAction SilentlyContinue)) {
    Write-Host '[perfmode] no ASUS ACPI interface, skipped'
    return
}
$action = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$root\scripts\Set-PerfMode.ps1`" -FromRequest"
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 1) -MultipleInstances Queue
Register-ScheduledTask -TaskName 'devdesk-perfmode' -Action $action -Principal $principal -Settings $settings -Description 'Switches the ASUS Silent / Performance / Turbo mode for the devdesk dashboard' -Force | Out-Null
Write-Host '[perfmode] devdesk-perfmode task registered'
