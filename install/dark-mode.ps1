param([string]$BackupDir)

$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize'
New-Item -ItemType Directory -Force $BackupDir | Out-Null
$current = Get-ItemProperty $key
@{ AppsUseLightTheme = $current.AppsUseLightTheme; SystemUsesLightTheme = $current.SystemUsesLightTheme } |
    ConvertTo-Json | Set-Content (Join-Path $BackupDir 'theme.json')

Set-ItemProperty $key -Name AppsUseLightTheme -Value 0 -Type DWord
Set-ItemProperty $key -Name SystemUsesLightTheme -Value 0 -Type DWord
Set-ItemProperty $key -Name EnableTransparency -Value 1 -Type DWord
Write-Host '[theme] dark mode on'
