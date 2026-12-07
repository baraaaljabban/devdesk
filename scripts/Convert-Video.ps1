param([Parameter(Mandatory)][string]$In, [Parameter(Mandatory)][string]$Out, [int]$Height = 1440, [int]$Mbps = 16)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$ext = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
function Wait-Op($op, [Type]$type) {
    $m = ($ext | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' }).MakeGenericMethod($type)
    $t = $m.Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result
}
function Wait-Progress($op) {
    $m = ($ext | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress`1' }).MakeGenericMethod([double])
    $t = $m.Invoke($null, @($op)); $t.Wait(-1) | Out-Null
}
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]

$src = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync((Resolve-Path $In).Path)) ([Windows.Storage.StorageFile])
$dir = Split-Path ([IO.Path]::GetFullPath($Out)) -Parent
$folder = Wait-Op ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync($dir)) ([Windows.Storage.StorageFolder])
$dst = Wait-Op ($folder.CreateFileAsync((Split-Path $Out -Leaf), [Windows.Storage.CreationCollisionOption]::ReplaceExisting)) ([Windows.Storage.StorageFile])
$profile = Wait-Op ([Windows.Media.MediaProperties.MediaEncodingProfile]::CreateFromFileAsync($src)) ([Windows.Media.MediaProperties.MediaEncodingProfile])
$w = $profile.Video.Width; $h = $profile.Video.Height
if ($h -gt $Height) {
    $profile.Video.Width = [uint32]([math]::Round($w * $Height / $h / 2) * 2)
    $profile.Video.Height = [uint32]$Height
}
$profile.Video.Bitrate = [uint32]($Mbps * 1000000)
$profile.Video.Subtype = 'H264'
$profile.Audio = $null
$profile.Container.Subtype = 'MPEG4'
$tc = New-Object Windows.Media.Transcoding.MediaTranscoder
$tc.HardwareAccelerationEnabled = $true
$prep = Wait-Op ($tc.PrepareFileTranscodeAsync($src, $dst, $profile)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
if (-not $prep.CanTranscode) { throw "cannot transcode: $($prep.FailureReason)" }
Wait-Progress ($prep.TranscodeAsync())
"$($w)x$($h) -> $($profile.Video.Width)x$($profile.Video.Height)"
