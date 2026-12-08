param([ValidateSet('status', 'silent', 'performance', 'turbo')][string]$Mode = 'status', [switch]$FromRequest)
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'devdesk'
$request = Join-Path $dir 'perf-request.txt'
$result = Join-Path $dir 'perf-result.json'
$device = [uint32]0x00120075

function Out-Result($obj) {
    $json = $obj | ConvertTo-Json -Compress
    if ($FromRequest) { Set-Content -Path $result -Value $json -Encoding UTF8 }
    $json
}

function Get-Wmnb { Get-CimInstance -Namespace root/wmi -ClassName AsusAtkWmi_WMNB }

if ($FromRequest) {
    $Mode = (Get-Content $request -Raw).Trim()
    Remove-Item $result -ErrorAction SilentlyContinue
}

if ($Mode -eq 'status') {
    $ok = $false
    try {
        if (Get-CimClass -Namespace root/wmi -ClassName AsusAtkWmi_WMNB -ErrorAction Stop) {
            try {
                $d = (Invoke-CimMethod -InputObject (Get-Wmnb) -MethodName DSTS -Arguments @{ Device_ID = $device }).device_status
                $ok = (([uint32]$d) -band 0x00010000) -ne 0
            } catch { $ok = $_.Exception.Message -match 'denied' }
        }
    } catch {}
    Out-Result @{ available = $ok }
    exit 0
}

$policy = @{ performance = 0; turbo = 1; silent = 2 }
$acMode = @{ silent = 1; performance = 2; turbo = 3 }
$acBit = @{ silent = 2; performance = 4; turbo = 8 }

try {
    $r = Invoke-CimMethod -InputObject (Get-Wmnb) -MethodName DEVS -Arguments @{ Device_ID = $device; Control_status = [uint32]$policy[$Mode] }
    if ($r.result -ne 1) { Out-Result @{ ok = $false; error = "BIOS returned $($r.result)" }; exit 3 }
} catch {
    if ($_.Exception.Message -match 'denied') { Out-Result @{ ok = $false; error = 'access denied' }; exit 5 }
    Out-Result @{ ok = $false; error = $_.Exception.Message }; exit 1
}

$key = 'HKLM:\SOFTWARE\ASUS\Armoury Crate Service\ThrottlePlugin'
if (Test-Path "$key\ROG ATKStatus") {
    try {
        Add-Type -AssemblyName System.Windows.Forms
        $onBattery = [System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus -eq 'Offline'
        Set-ItemProperty "$key\ROG ATKStatus" -Name ($(if ($onBattery) { 'ThrottleModeOnDC' } else { 'ThrottleModeOnAC' })) -Value $acMode[$Mode] -Type DWord
        if (Test-Path "$key\External") { Set-ItemProperty "$key\External" -Name SelectedMode -Value $acBit[$Mode] -Type DWord }
    } catch {}
}

Out-Result @{ ok = $true; mode = $Mode }
