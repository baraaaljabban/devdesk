$global:DevDeskFun = Get-Content "$global:DevDesk\data\fun.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$global:DevDeskRng = New-Object System.Random

function joke { Write-Host ('  ' + ($global:DevDeskFun.jokes | Get-Random)) -ForegroundColor Yellow }
function fortune { Write-Host ('  ' + ($global:DevDeskFun.quotes | Get-Random)) -ForegroundColor Cyan }

function Show-DevDeskGreeting {
    $name = (Get-Culture).TextInfo.ToTitleCase($env:USERNAME)
    $hour = (Get-Date).Hour
    $e = { param($cp) [char]::ConvertFromUtf32($cp) }
    $line = switch ($hour) {
        { $_ -ge 5 -and $_ -lt 12 } { "Sabah el kheir ya $name $(& $e 0x2615)  yalla nebda"; break }
        { $_ -ge 12 -and $_ -lt 17 } { "Ahlain ya $name $(& $e 0x1F680)  shu fi 3ana lyom?"; break }
        { $_ -ge 17 -and $_ -lt 22 } { "Masa el kheir ya $name $(& $e 0x1F319)  akher sprint lal nhar"; break }
        default { "Sahran ya m3allem? $(& $e 0x1F989)  ma tensa tnam" }
    }
    Write-Host ''
    Write-Host "  $line" -ForegroundColor Magenta
    Write-Host ('  ' + (& $e 0x1F4AC) + ' ' + ($global:DevDeskFun.jokes | Get-Random)) -ForegroundColor DarkGray
    Write-Host ''
}

function matrix {
    $esc = [char]27
    $chars = ('ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉ0123456789ABCDEF<>{}[]=+*$#').ToCharArray()
    $rng = $global:DevDeskRng
    $w = $Host.UI.RawUI.WindowSize.Width
    $h = $Host.UI.RawUI.WindowSize.Height
    $trail = [math]::Max(8, [int]($h / 3))
    $drops = @(for ($i = 0; $i -lt $w; $i++) { $rng.Next(-$h, $h) })
    [Console]::CursorVisible = $false
    [Console]::Write("$esc[2J")
    try {
        while (-not [Console]::KeyAvailable) {
            $sb = New-Object System.Text.StringBuilder
            for ($x = 0; $x -lt $w - 1; $x += 2) {
                $y = $drops[$x]
                if ($y -ge 0 -and $y -lt $h - 1) {
                    [void]$sb.Append("$esc[$($y + 1);$($x + 1)H$esc[97m$($chars[$rng.Next($chars.Length)])")
                }
                if ($y -ge 1 -and $y - 1 -lt $h - 1) {
                    [void]$sb.Append("$esc[$y;$($x + 1)H$esc[32m$($chars[$rng.Next($chars.Length)])")
                }
                $t = $y - $trail
                if ($t -ge 0 -and $t -lt $h - 1) { [void]$sb.Append("$esc[$($t + 1);$($x + 1)H ") }
                $drops[$x] = if ($t -ge $h) { $rng.Next(-$h, 0) } else { $y + 1 }
            }
            [Console]::Write($sb.ToString())
            Start-Sleep -Milliseconds 45
        }
        [void][Console]::ReadKey($true)
    } finally {
        [Console]::Write("$esc[0m$esc[2J$esc[H")
        [Console]::CursorVisible = $true
    }
}

function coffee([int]$Minutes = 25, [string]$Label = 'Focus') {
    $total = $Minutes * 60
    $end = (Get-Date).AddSeconds($total)
    $cup = [char]::ConvertFromUtf32(0x2615)
    try {
        while ((Get-Date) -lt $end) {
            $left = $end - (Get-Date)
            $pct = [math]::Min(100, [int](100 - 100 * $left.TotalSeconds / $total))
            Write-Progress -Activity "$cup $Label" -Status ('{0:mm\:ss} left' -f $left) -PercentComplete $pct
            Start-Sleep -Seconds 1
        }
    } finally {
        Write-Progress -Activity "$cup $Label" -Completed
    }
    Send-DevDeskToast "$cup $Label done" "$Minutes min finished. Stretch, drink water, then back at it."
    Write-Host "  $cup $Label done - take 5." -ForegroundColor Green
}
