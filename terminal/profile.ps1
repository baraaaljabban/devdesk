$global:DevDesk = Split-Path $PSScriptRoot -Parent
$env:DEVDESK = $global:DevDesk
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

foreach ($p in @("$env:LOCALAPPDATA\Programs\oh-my-posh\bin", "$env:LOCALAPPDATA\Microsoft\WinGet\Links")) {
    if ((Test-Path $p) -and ($env:Path -notlike "*$p*")) { $env:Path += ";$p" }
}

$psrl = Get-Module PSReadLine
if ($psrl -and $psrl.Version -ge [version]'2.2.0') {
    Set-PSReadLineOption -PredictionSource History -PredictionViewStyle ListView -HistoryNoDuplicates -BellStyle None
    if ($PSVersionTable.PSVersion.Major -ge 7) { Set-PSReadLineOption -PredictionSource HistoryAndPlugin }
}
if ($psrl) {
    Set-PSReadLineKeyHandler -Key Tab -Function MenuComplete
    Set-PSReadLineKeyHandler -Key UpArrow -Function HistorySearchBackward
    Set-PSReadLineKeyHandler -Key DownArrow -Function HistorySearchForward
}

$ompExe = Get-Command oh-my-posh -ErrorAction SilentlyContinue
if ($ompExe) {
    $ompConfig = "$global:DevDesk\terminal\devdesk.omp.json"
    $cacheDir = "$global:DevDesk\terminal\.cache"
    $key = '{0}-{1}-{2}' -f $PSVersionTable.PSVersion.Major, (Get-Item $ompConfig).LastWriteTimeUtc.Ticks, (Get-Item $ompExe.Source).LastWriteTimeUtc.Ticks
    $cacheFile = "$cacheDir\omp-$key.ps1"
    if (-not (Test-Path $cacheFile)) {
        New-Item -ItemType Directory -Force $cacheDir | Out-Null
        Get-ChildItem $cacheDir -Filter "omp-$($PSVersionTable.PSVersion.Major)-*.ps1" | Remove-Item -Force
        oh-my-posh init pwsh --config $ompConfig --print | Set-Content $cacheFile -Encoding UTF8
    }
    . $cacheFile
}
if (Get-Command zoxide -ErrorAction SilentlyContinue) {
    Invoke-Expression (& { (zoxide init powershell | Out-String) })
}

$null = Register-EngineEvent -SourceIdentifier PowerShell.OnIdle -MaxTriggerCount 1 -Action {
    if (Get-Module -ListAvailable Terminal-Icons) { Import-Module Terminal-Icons -Global }
    if ((Get-Command fzf -ErrorAction SilentlyContinue) -and (Get-Module -ListAvailable PSFzf)) {
        Import-Module PSFzf -Global
        Set-PsFzfOption -PSReadlineChordProvider 'Ctrl+t' -PSReadlineChordReverseHistory 'Ctrl+r'
    }
}

. "$global:DevDesk\terminal\commands.ps1"
. "$global:DevDesk\terminal\fun.ps1"
. "$global:DevDesk\terminal\notify.ps1"

Show-DevDeskGreeting
