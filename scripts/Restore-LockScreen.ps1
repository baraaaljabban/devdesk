$key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\PersonalizationCSP'
foreach ($name in 'LockScreenImagePath', 'LockScreenImageUrl', 'LockScreenImageStatus') {
    Remove-ItemProperty $key -Name $name -ErrorAction SilentlyContinue
}
Unregister-ScheduledTask -TaskName 'devdesk-lockscreen' -Confirm:$false -ErrorAction SilentlyContinue
Write-Host 'Lock screen restored to Windows defaults (Settings > Personalization > Lock screen works again).'
