$ErrorActionPreference = 'Stop'
$missing = @()
if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { $missing += 'Windows x64, 64-bit PowerShell' }
foreach ($tool in 'git.exe', 'npm.cmd', 'curl.exe', 'rustc.exe', 'cargo.exe') {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { $missing += $tool }
}
$node = [version]'0.0.0'
if (Get-Command node.exe -ErrorAction SilentlyContinue) { $node = [version]((node.exe -v).TrimStart('v')) }
if (-not (($node.Major -eq 22 -and $node -ge [version]'22.22.2') -or
           ($node.Major -eq 24 -and $node -ge [version]'24.15.0') -or $node.Major -ge 26)) {
  $missing += 'Node.js ^22.22.2, ^24.15.0 or >=26.0.0 (24.24.0 recommended)'
}
if ((Get-Command rustc.exe -ErrorAction SilentlyContinue) -and -not ((rustc.exe -vV) -match 'host: x86_64-pc-windows-msvc')) {
  $missing += 'stable-x86_64-pc-windows-msvc Rust toolchain'
}
$programs = [Environment]::GetFolderPath('ProgramFilesX86')
$vs = Join-Path $programs 'Microsoft Visual Studio\Installer\vswhere.exe'
if (-not (Test-Path $vs) -or -not (& $vs -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath)) {
  $missing += 'Visual Studio Build Tools with Desktop development with C++'
}
if (-not (Test-Path "$programs\Windows Kits\10\Lib\*\um\x64\kernel32.lib")) { $missing += 'Windows 10/11 SDK' }
$clients = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\*', 'HKCU:\Software\Microsoft\EdgeUpdate\Clients\*'
if (-not (Get-ItemProperty -Path $clients -ErrorAction SilentlyContinue | Where-Object { $_.name -like '*WebView2*' -and $_.pv -ne '0.0.0.0' })) {
  $missing += 'Microsoft Edge WebView2 Runtime'
}
if ($missing.Count) {
  foreach ($item in $missing) { Write-Output "Missing: $item" }
  exit 1
}
Write-Output 'Prerequisites available. From the repository root run npm.cmd ci and then npm.cmd run build:all.'
