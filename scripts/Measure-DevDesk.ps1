param([int]$Seconds = 15)

$all = Get-CimInstance Win32_Process
$byParent = $all | Group-Object ParentProcessId -AsHashTable -AsString

function Get-Tree($ids) {
    $out = New-Object System.Collections.Generic.HashSet[int]
    $queue = [System.Collections.Generic.Queue[int]]::new()
    foreach ($i in $ids) { $queue.Enqueue([int]$i) }
    while ($queue.Count) {
        $p = $queue.Dequeue()
        if (-not $out.Add($p)) { continue }
        if ($byParent -and $byParent.ContainsKey([string]$p)) { foreach ($c in $byParent[[string]$p]) { $queue.Enqueue([int]$c.ProcessId) } }
    }
    $out
}

$sensorPs = $all | Where-Object { $_.Name -eq 'powershell.exe' -and $_.CommandLine -like '*scripts\sensors.ps1*' }
$groups = [ordered]@{
    'Dashboard server (node)' = Get-Tree ($all | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*devdesk*server.js*' }).ProcessId
    'Lively wallpaper (+WebView2)' = Get-Tree ($all | Where-Object { $_.Name -like 'Lively*' -and $_.ParentProcessId -notin ($all | Where-Object Name -like 'Lively*').ProcessId }).ProcessId
    'Sensors (LibreHardwareMonitorLib)' = Get-Tree (@($sensorPs.ProcessId) + @($sensorPs.ParentProcessId | Where-Object { ($all | Where-Object ProcessId -eq $_).Name -eq 'conhost.exe' }))
    'PowerToys' = Get-Tree ($all | Where-Object { $_.Name -eq 'PowerToys.exe' }).ProcessId
}

$cores = [Environment]::ProcessorCount
$t0 = @{}
foreach ($g in $groups.Keys) { foreach ($procId in $groups[$g]) { $p = Get-Process -Id $procId -ErrorAction SilentlyContinue; if ($p) { $t0[$procId] = $p.TotalProcessorTime.TotalMilliseconds } } }

$gpuSamples = Get-Counter '\GPU Engine(*)\Utilization Percentage' -SampleInterval 1 -MaxSamples $Seconds -ErrorAction SilentlyContinue
$gpuByPid = @{}
foreach ($s in $gpuSamples) {
    foreach ($c in $s.CounterSamples) {
        if ($c.InstanceName -match 'pid_(\d+)_') { $k = [int]$Matches[1]; $gpuByPid[$k] = ($gpuByPid[$k] + $c.CookedValue) }
    }
}
$elapsed = [math]::Max(1, $gpuSamples.Count)

$rows = foreach ($g in $groups.Keys) {
    $cpuMs = 0; $ws = 0; $priv = 0; $gpu = 0; $n = 0
    foreach ($procId in $groups[$g]) {
        $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
        if (-not $p) { continue }
        $n++
        if ($t0.ContainsKey($procId)) { $cpuMs += $p.TotalProcessorTime.TotalMilliseconds - $t0[$procId] }
        $ws += $p.WorkingSet64
        $priv += $p.PrivateMemorySize64
        $gpu += [double]$gpuByPid[$procId]
    }
    [pscustomobject]@{
        Component = $g
        Procs = $n
        'CPU %' = [math]::Round(100 * $cpuMs / ($elapsed * 1000 * $cores), 2)
        'RAM MB' = [math]::Round($ws / 1MB)
        'Private MB' = [math]::Round($priv / 1MB)
        'GPU %' = [math]::Round($gpu / $elapsed, 1)
    }
}
$rows
