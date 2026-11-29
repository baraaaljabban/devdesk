param([string]$BackupDir)

$root = Split-Path $PSScriptRoot -Parent
$hook = ". `"$root\terminal\profile.ps1`""

$profiles = @(
    "$env:USERPROFILE\Documents\WindowsPowerShell\Microsoft.PowerShell_profile.ps1",
    "$env:USERPROFILE\Documents\PowerShell\Microsoft.PowerShell_profile.ps1"
)

foreach ($p in $profiles) {
    New-Item -ItemType Directory -Force (Split-Path $p) | Out-Null
    if (Test-Path $p) {
        if ((Get-Content $p -Raw) -match [regex]::Escape($hook)) { Write-Host "[profile] already hooked: $p"; continue }
        New-Item -ItemType Directory -Force $BackupDir | Out-Null
        Copy-Item $p (Join-Path $BackupDir ((Split-Path (Split-Path $p) -Leaf) + '_profile.ps1'))
        Add-Content $p "`n$hook" -Encoding UTF8
    } else {
        Set-Content $p $hook -Encoding UTF8
    }
    Write-Host "[profile] hooked: $p"
}

Get-ChildItem $root -Recurse -Filter *.ps1 | Where-Object FullName -notmatch '\\backups\\' | ForEach-Object {
    $bytes = [IO.File]::ReadAllBytes($_.FullName)
    if (-not ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF)) {
        $text = [Text.Encoding]::UTF8.GetString($bytes)
        [IO.File]::WriteAllText($_.FullName, $text, (New-Object Text.UTF8Encoding $true))
    }
}

node "$PSScriptRoot\configure-terminal.js" $BackupDir
