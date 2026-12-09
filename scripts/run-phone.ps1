param(
  [Parameter(Mandatory = $true)]
  [string]$DeviceId,
  [string]$AdbPath = "$env:LOCALAPPDATA\Android\sdk\platform-tools\adb.exe",
  [switch]$CheckOnly
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $AdbPath)) {
  throw 'ADB was not found. Supply -AdbPath with the Android SDK adb.exe location.'
}
Get-Command flutter -ErrorAction Stop | Out-Null
$health = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/health' -TimeoutSec 10
if ($health.status -ne 'ok') { throw 'FleetSync API is not healthy. Start Docker Compose first.' }

$phoneState = & $AdbPath -s $DeviceId get-state
if ($LASTEXITCODE -ne 0 -or $phoneState -ne 'device') {
  throw 'Connect and unlock the selected phone, then authorize USB debugging.'
}
& $AdbPath -s $DeviceId reverse tcp:3000 tcp:3000
if ($LASTEXITCODE -ne 0) { throw 'Could not forward the API port over USB.' }
& $AdbPath -s $DeviceId reverse --list
if ($LASTEXITCODE -ne 0) { throw 'Could not verify USB forwarding.' }
if ($CheckOnly) {
  Write-Output 'API and phone are ready; USB forwarding has been restored.'
  return
}

$mobileDirectory = Join-Path $PSScriptRoot '..\apps\mobile'
Push-Location $mobileDirectory
try {
  & flutter run -d $DeviceId --debug --dart-define=API_URL=http://127.0.0.1:3000 --dart-define=ALLOW_INSECURE_API=true
  if ($LASTEXITCODE -ne 0) { throw 'Flutter failed to run on the phone. See output above.' }
} finally {
  Pop-Location
}
