[CmdletBinding()]
param(
  [ValidatePattern('^(latest|v?[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.-]+)?)$')]
  [string]$Version = 'latest',
  [switch]$DryRun,
  [switch]$Uninstall
)
$ErrorActionPreference = 'Stop'
if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64' -and $env:PROCESSOR_ARCHITEW6432 -ne 'AMD64') {
  throw 'PerplexiCode Desktop requires Windows x64.'
}
if ($Uninstall) {
  $exe = Join-Path $env:LOCALAPPDATA 'PerplexiCode Desktop\uninstall.exe'
  Write-Output "Run $exe"
  if ($DryRun) { return }
  if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) {
    throw 'Default uninstaller not found. Use Settings > Apps > Installed apps to remove a custom installation.'
  }
  $proc = Start-Process -FilePath $exe -Wait -PassThru
  if ($proc.ExitCode -ne 0) { throw "Uninstaller failed ($($proc.ExitCode))." }
  return
}
$base = 'https://github.com/MRX7999/PerplexiCode-Desktop/releases'
if ($Version -eq 'latest') { $base += '/latest/download' }
else { $base += '/download/v' + ($Version -replace '^v', '') }
$asset = 'PerplexiCode-Desktop-windows-x64-setup.exe'
Write-Output "Download $base/$asset, verify against $base/SHA256SUMS.txt and run the NSIS installer."
if ($DryRun) { return }
$tmp = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  $exe = Join-Path $tmp $asset
  $checksums = Join-Path $tmp 'SHA256SUMS.txt'
  try {
    Invoke-WebRequest -Uri "$base/SHA256SUMS.txt" -OutFile $checksums -UseBasicParsing
    $pattern = '^([A-Fa-f0-9]{64})  ' + [regex]::Escape($asset) + '$'
    $lines = @(Select-String -LiteralPath $checksums -Pattern $pattern -CaseSensitive)
    if ($lines.Count -ne 1) { throw 'Missing or duplicate SHA-256 entry.' }
    Invoke-WebRequest -Uri "$base/$asset" -OutFile $exe -UseBasicParsing
  } catch {
    throw "Cannot download verified release $Version. Check connectivity and public release availability. $_"
  }
  if ((Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash -ne $lines[0].Matches[0].Groups[1].Value) {
    throw 'SHA-256 mismatch. Nothing installed.'
  }
  $proc = Start-Process -FilePath $exe -Wait -PassThru
  if ($proc.ExitCode -ne 0) { throw "Installer failed ($($proc.ExitCode))." }
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force
}
