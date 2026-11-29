$global:DevDeskNotifySeconds = 15
$global:DevDeskNotifySkip = @('ssh', 'vim', 'nvim', 'less', 'more', 'man', 'matrix', 'coffee', 'code', 'python', 'node', 'pwsh', 'powershell', 'claude', 'serve', 'dlogs', 'nd')
$global:DevDeskLastHistoryId = (Get-History -Count 1).Id

function global:Send-DevDeskToast([string]$Title, [string]$Message) {
    $enc = { param($s) [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s)) }
    Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$global:DevDesk\scripts\toast.ps1`"",
        (& $enc $Title), (& $enc $Message)
    )
}

function global:Invoke-DevDeskNotify {
    $h = Get-History -Count 1
    if (-not $h -or $h.Id -eq $global:DevDeskLastHistoryId) { return }
    $global:DevDeskLastHistoryId = $h.Id
    $secs = ($h.EndExecutionTime - $h.StartExecutionTime).TotalSeconds
    if ($secs -lt $global:DevDeskNotifySeconds) { return }
    $first = ($h.CommandLine.Trim() -split '\s+')[0]
    if ($global:DevDeskNotifySkip -contains $first) { return }
    $took = if ($secs -ge 60) { '{0}m {1}s' -f [int][math]::Floor($secs / 60), [int]($secs % 60) } else { '{0}s' -f [int]$secs }
    $cmd = if ($h.CommandLine.Length -gt 80) { $h.CommandLine.Substring(0, 77) + '...' } else { $h.CommandLine }
    Send-DevDeskToast "Done in $took" $cmd
}

if (Get-Command oh-my-posh -ErrorAction SilentlyContinue) {
    function global:Set-PoshContext { Invoke-DevDeskNotify }
} else {
    $global:DevDeskOriginalPrompt = $function:prompt
    function global:prompt { Invoke-DevDeskNotify; & $global:DevDeskOriginalPrompt }
}
