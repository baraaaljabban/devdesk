param([switch]$SkipTools)

$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
$backup = Join-Path $root "backups\$(Get-Date -Format yyyyMMdd-HHmmss)"

if (-not $SkipTools) { & "$root\install\tools.ps1" }
& "$root\install\terminal.ps1" -BackupDir $backup
& "$root\install\dark-mode.ps1" -BackupDir $backup
& "$root\install\sensors.ps1"
& "$root\install\perfmode.ps1"
& "$root\install\dashboard.ps1"
& "$root\install\shortcut.ps1"
& "$root\install\tidy.ps1"
& "$root\install\worklog.ps1"
& "$root\install\lockscreen.ps1" -BackupDir $backup

Write-Host "`nBackups in $backup" -ForegroundColor DarkGray
