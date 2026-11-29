param([string]$LibDir)

$out = Join-Path $env:LOCALAPPDATA 'devdesk\sensors.json'
New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
$tmp = "$out.tmp"

[AppDomain]::CurrentDomain.add_AssemblyResolve({
    param($s, $e)
    $candidate = Join-Path $LibDir ((New-Object Reflection.AssemblyName $e.Name).Name + '.dll')
    if (Test-Path $candidate) { return [Reflection.Assembly]::LoadFrom($candidate) }
    $null
}.GetNewClosure())
[void][Reflection.Assembly]::LoadFrom((Join-Path $LibDir 'LibreHardwareMonitorLib.dll'))

$computer = New-Object LibreHardwareMonitor.Hardware.Computer
$computer.IsCpuEnabled = $true
$computer.IsGpuEnabled = $true
$computer.IsStorageEnabled = $true
$computer.Open()

function Read-Sensors($hw) {
    $hw.Update()
    foreach ($s in $hw.Sensors) {
        if ($null -ne $s.Value) {
            [pscustomobject]@{ hw = $hw.Name; type = [string]$hw.HardwareType; kind = [string]$s.SensorType; name = $s.Name; value = [math]::Round([double]$s.Value, 1) }
        }
    }
    foreach ($sub in $hw.SubHardware) { Read-Sensors $sub }
}

try {
    while ($true) {
        $sensors = @(foreach ($hw in $computer.Hardware) { Read-Sensors $hw })
        $pick = { param($type, $kind, $pattern) ($sensors | Where-Object { $_.type -like $type -and $_.kind -eq $kind -and $_.name -match $pattern } | Select-Object -First 1).value }
        $data = [ordered]@{
            at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
            cpuTemp = & $pick 'Cpu' 'Temperature' 'Tctl|Package|Core \(Tctl'
            cpuPower = & $pick 'Cpu' 'Power' 'Package'
            cpuClock = ($sensors | Where-Object { $_.type -eq 'Cpu' -and $_.kind -eq 'Clock' -and $_.name -match '^Core #' } | Measure-Object value -Maximum).Maximum
            gpus = @($computer.Hardware | Where-Object { [string]$_.HardwareType -like 'Gpu*' } | ForEach-Object {
                $n = $_.Name
                $temps = @($sensors | Where-Object { $_.hw -eq $n -and $_.kind -eq 'Temperature' })
                $core = ($temps | Where-Object { $_.name -match 'Core|^GPU$|Edge|VR SoC' } | Select-Object -First 1).value
                if ($null -eq $core -and $temps.Count) { $core = $temps[0].value }
                @{ name = $n; temp = $core; hotspot = ($temps | Where-Object { $_.name -match 'Hot ?Spot|Junction' } | Select-Object -First 1).value }
            })
            disks = @($sensors | Where-Object { $_.type -eq 'Storage' -and $_.kind -eq 'Temperature' -and $_.name -match 'Composite|^Temperature$' } | ForEach-Object { @{ name = $_.hw; temp = $_.value } })
        }
        $data | ConvertTo-Json -Depth 4 -Compress | Set-Content $tmp -Encoding UTF8
        Move-Item $tmp $out -Force
        Start-Sleep -Seconds 3
    }
} finally {
    $computer.Close()
}
