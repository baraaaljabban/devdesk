param([string]$Url = 'http://localhost:4317/lock')

$dir = Join-Path $env:ProgramData 'devdesk\lock'
New-Item -ItemType Directory -Force $dir | Out-Null

try { if (-not (Invoke-RestMethod 'http://localhost:4317/health' -TimeoutSec 3).ok) { exit 0 } } catch { exit 0 }

$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
    Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { exit 1 }

$key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\PersonalizationCSP'
$current = (Get-ItemProperty $key -ErrorAction SilentlyContinue).LockScreenImagePath
$next = if ($current -like '*lock-a.png') { Join-Path $dir 'lock-b.png' } else { Join-Path $dir 'lock-a.png' }
$tmp = Join-Path $dir 'render.png'
Remove-Item $tmp -ErrorAction SilentlyContinue

$profileDir = Join-Path $env:TEMP 'devdesk-edge-headless'
$p = Start-Process $edge -ArgumentList @(
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--window-size=2560,1440', '--virtual-time-budget=6000', "--user-data-dir=`"$profileDir`"",
    "--screenshot=`"$tmp`"", $Url
) -WindowStyle Hidden -PassThru
if (-not $p.WaitForExit(45000)) { $p | Stop-Process -Force; exit 1 }
if (-not (Test-Path $tmp) -or (Get-Item $tmp).Length -lt 50000) { exit 1 }

Move-Item $tmp $next -Force
if (-not (Test-Path $key)) { New-Item $key -Force | Out-Null }
Set-ItemProperty $key -Name LockScreenImagePath -Value $next -Type String
Set-ItemProperty $key -Name LockScreenImageUrl -Value $next -Type String
Set-ItemProperty $key -Name LockScreenImageStatus -Value 1 -Type DWord
