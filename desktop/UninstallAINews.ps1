$ErrorActionPreference = 'SilentlyContinue'

$appRoot = Join-Path $env:LOCALAPPDATA 'AINews'
$cfgPath = Join-Path $appRoot 'app-config.json'
$serverScript = $null
if (Test-Path -LiteralPath $cfgPath) {
  try {
    $cfg = [System.IO.File]::ReadAllText($cfgPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
    if ($cfg.projectDir) {
      $serverScript = Join-Path ([string]$cfg.projectDir) 'preview_server.mjs'
    }
  } catch {}
}

Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object {
  $_.CommandLine -and $_.CommandLine -like '*AINewsHost.ps1*'
} | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force
}

Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {
  $_.CommandLine -and (
    ($serverScript -and $_.CommandLine -like "*$serverScript*") -or
    ($_.CommandLine -like '*preview_server.mjs*')
  )
} | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force
}

$desktopLnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'AI News.lnk'
$startMenuLnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'AI News.lnk'

if (Test-Path -LiteralPath $desktopLnk) { Remove-Item -LiteralPath $desktopLnk -Force }
if (Test-Path -LiteralPath $startMenuLnk) { Remove-Item -LiteralPath $startMenuLnk -Force }

$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AINews'
if (Test-Path -LiteralPath $uninstallKey) {
  Remove-Item -LiteralPath $uninstallKey -Recurse -Force
}

Write-Output 'AI News desktop integration removed (project source files were kept intact).'
