$root = Split-Path $PSScriptRoot -Parent
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop 'devdesk.lnk'
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($lnk)
$s.TargetPath = "$env:WINDIR\System32\conhost.exe"
$s.Arguments = "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$root\scripts\Start-DevDesk.ps1`""
$s.WorkingDirectory = $root
$s.IconLocation = "$env:WINDIR\System32\imageres.dll,186"
$s.Description = 'Bring the devdesk dashboard wallpaper back'
$s.Save()
Write-Host "[shortcut] $lnk"
