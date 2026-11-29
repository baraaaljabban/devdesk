[CmdletBinding(SupportsShouldProcess)]
param(
    [double]$MinAgeDays = 1,
    [string]$Desktop = [Environment]::GetFolderPath('Desktop'),
    [string]$Inbox = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Desktop Inbox')
)

$rules = @(
    @{ Folder = 'IDs & Personal'; Name = '(?i)passport|visa|\bic\b|identity|birth.?cert|driving' },
    @{ Folder = 'CVs'; Name = '(?i)\bcv\b|resume|curriculum' },
    @{ Folder = 'Finance'; Name = '(?i)credit.?card|bank|statement|invoice|receipt|tax|payslip' },
    @{ Folder = 'Work'; Name = '(?i)timesheet|contract|offer.?letter' },
    @{ Folder = 'Screenshots'; Name = '(?i)^screenshot' },
    @{ Folder = 'Images'; Ext = '.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.bmp', '.svg' },
    @{ Folder = 'Videos'; Ext = '.mp4', '.mov', '.mkv', '.avi', '.webm' },
    @{ Folder = 'Archives'; Ext = '.zip', '.rar', '.7z', '.tar', '.gz' },
    @{ Folder = 'Scripts'; Ext = '.ps1', '.cmd', '.bat', '.sh', '.py', '.js' },
    @{ Folder = 'Installers'; Ext = '.exe', '.msi', '.msix' },
    @{ Folder = 'Docs'; Ext = '.pdf', '.docx', '.doc', '.xlsx', '.xls', '.pptx', '.csv', '.txt', '.md', '.json' }
)

$skipExt = '.lnk', '.url', '.ini'
$cutoff = (Get-Date).AddDays(-$MinAgeDays)

function Get-Category($file) {
    foreach ($r in $rules) {
        if ($r.Name -and $file.BaseName -match $r.Name) { return $r.Folder }
        if ($r.Ext -and $r.Ext -contains $file.Extension.ToLower()) { return $r.Folder }
    }
    'Other'
}

function Get-FreePath($dir, $name) {
    $target = Join-Path $dir $name
    $base = [IO.Path]::GetFileNameWithoutExtension($name)
    $ext = [IO.Path]::GetExtension($name)
    $n = 2
    while (Test-Path -LiteralPath $target) { $target = Join-Path $dir "$base ($n)$ext"; $n++ }
    $target
}

$files = Get-ChildItem -LiteralPath $Desktop -File -Force | Where-Object {
    $newest = if ($_.CreationTime -gt $_.LastWriteTime) { $_.CreationTime } else { $_.LastWriteTime }
    $skipExt -notcontains $_.Extension.ToLower() -and
    -not ($_.Attributes -band [IO.FileAttributes]::Hidden) -and
    $newest -lt $cutoff
}

$moved = 0
foreach ($f in $files) {
    $cat = Get-Category $f
    $dir = Join-Path $Inbox $cat
    if ($PSCmdlet.ShouldProcess($f.Name, "Move to $cat")) {
        New-Item -ItemType Directory -Force $dir | Out-Null
        $target = Get-FreePath $dir $f.Name
        Move-Item -LiteralPath $f.FullName -Destination $target
        Add-Content (Join-Path $Inbox '_tidy.log') ("{0:yyyy-MM-dd HH:mm}  {1}  ->  {2}" -f (Get-Date), $f.FullName, $target) -Encoding UTF8
        $moved++
    }
}
if (-not $WhatIfPreference) { Write-Host "Moved $moved file(s) into $Inbox" }
