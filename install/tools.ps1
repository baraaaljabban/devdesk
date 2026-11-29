$ErrorActionPreference = 'Continue'

$packages = @(
    @{ Id = 'Microsoft.PowerShell'; Scope = $null },
    @{ Id = 'JanDeDobbeleer.OhMyPosh'; Scope = 'user' },
    @{ Id = 'ajeetdsouza.zoxide'; Scope = 'user' },
    @{ Id = 'junegunn.fzf'; Scope = 'user' },
    @{ Id = 'rocksdanister.LivelyWallpaper'; Scope = $null },
    @{ Id = 'Microsoft.PowerToys'; Scope = 'user' },
    @{ Id = 'LibreHardwareMonitor.LibreHardwareMonitor'; Scope = $null }
)

$installed = winget list --accept-source-agreements 2>$null | Out-String

foreach ($p in $packages) {
    if ($installed -match [regex]::Escape($p.Id)) {
        Write-Host "[skip] $($p.Id) already installed"
        continue
    }
    Write-Host "[install] $($p.Id)"
    $wingetArgs = @('install', '--id', $p.Id, '-e', '--silent', '--accept-package-agreements', '--accept-source-agreements')
    if ($p.Scope) { $wingetArgs += @('--scope', $p.Scope) }
    & winget @wingetArgs
    if ($LASTEXITCODE -ne 0 -and $p.Scope) {
        Write-Host "[retry] $($p.Id) without scope"
        & winget install --id $p.Id -e --silent --accept-package-agreements --accept-source-agreements
    }
    Write-Host "[done] $($p.Id) exit=$LASTEXITCODE"
}

$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')

$omp = Get-Command oh-my-posh -ErrorAction SilentlyContinue
if (-not $omp) { $omp = Get-Item "$env:LOCALAPPDATA\Programs\oh-my-posh\bin\oh-my-posh.exe" -ErrorAction SilentlyContinue }
if ($omp) {
    Write-Host '[font] CascadiaCode Nerd Font'
    & $omp.Source font install CascadiaCode --plain
}

Set-PSRepository PSGallery -InstallationPolicy Trusted -ErrorAction SilentlyContinue
if (-not (Get-PackageProvider -ListAvailable -Name NuGet -ErrorAction SilentlyContinue)) {
    Install-PackageProvider -Name NuGet -Scope CurrentUser -Force | Out-Null
}
foreach ($m in 'Terminal-Icons', 'PSFzf') {
    if (-not (Get-Module -ListAvailable $m)) {
        Write-Host "[module] $m (WinPS)"
        Install-Module $m -Scope CurrentUser -Force -AllowClobber
    }
}
$pwsh = Get-Command pwsh -ErrorAction SilentlyContinue
if (-not $pwsh -and (Test-Path "$env:ProgramFiles\PowerShell\7\pwsh.exe")) { $pwsh = Get-Item "$env:ProgramFiles\PowerShell\7\pwsh.exe" }
if ($pwsh) {
    Write-Host '[module] Terminal-Icons, PSFzf (pwsh)'
    & $pwsh.Source -NoProfile -Command "Set-PSRepository PSGallery -InstallationPolicy Trusted; foreach (`$m in 'Terminal-Icons','PSFzf') { if (-not (Get-Module -ListAvailable `$m)) { Install-Module `$m -Scope CurrentUser -Force -AllowClobber } }"
}
Write-Host '[all done]'
