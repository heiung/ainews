param(
  [switch]$ServerOnly
)

$ErrorActionPreference = 'SilentlyContinue'
$appDir = $PSScriptRoot
$port = if ($env:PORT -and $env:PORT.Trim()) { $env:PORT.Trim() } else { '3077' }
$appUrl = "http://127.0.0.1:$port"
$healthUrl = "$appUrl/api/version"

function Test-ServerReady {
  param(
    [string]$Url,
    [int]$TimeoutMs = 700
  )
  try {
    $req = [System.Net.HttpWebRequest]::Create($Url)
    $req.Method = 'GET'
    $req.Timeout = $TimeoutMs
    $req.ReadWriteTimeout = $TimeoutMs
    $req.KeepAlive = $false
    $resp = $req.GetResponse()
    $ok = ($resp.StatusCode -eq [System.Net.HttpStatusCode]::OK)
    $resp.Close()
    return $ok
  } catch {
    return $false
  }
}

function Find-NodeExecutable {
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source -and (Test-Path -LiteralPath $cmd.Source)) {
    return $cmd.Source
  }
  $candidates = @(
    'C:\Program Files\nodejs\node.exe',
    'C:\Program Files (x86)\nodejs\node.exe',
    'D:\node.js\node.exe'
  )
  foreach ($c in $candidates) {
    if (Test-Path -LiteralPath $c) { return $c }
  }
  return 'node.exe'
}

function Find-WebAppBrowser {
  $candidates = @(
    'C:\Program Files\Google\Chrome\Application\chrome.exe',
    'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
    (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'),
    'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    'C:\Program Files\Microsoft\Edge\Application\msedge.exe'
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) { return $c }
  }
  return $null
}

if (-not $ServerOnly) {
  $installedHost = Join-Path $env:LOCALAPPDATA 'AINews\AINewsHost.ps1'
  if (Test-Path -LiteralPath $installedHost) {
    $psiHost = New-Object System.Diagnostics.ProcessStartInfo
    $psiHost.FileName = 'powershell.exe'
    $psiHost.Arguments = '-Sta -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $installedHost + '"'
    $psiHost.WorkingDirectory = Split-Path -Parent $installedHost
    $psiHost.UseShellExecute = $false
    $psiHost.CreateNoWindow = $true
    [System.Diagnostics.Process]::Start($psiHost) | Out-Null
    exit 0
  }
}

$ready = Test-ServerReady -Url $healthUrl -TimeoutMs 600
if (-not $ready) {
  $serverScript = Join-Path $appDir 'preview_server.mjs'
  if (-not (Test-Path -LiteralPath $serverScript)) { exit 1 }

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = Find-NodeExecutable
  $psi.Arguments = '--watch "' + $serverScript + '"'
  $psi.WorkingDirectory = $appDir
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
  $psi.EnvironmentVariables['PORT'] = $port
  $psi.EnvironmentVariables['STRICT_PORT'] = '1'
  [System.Diagnostics.Process]::Start($psi) | Out-Null

  $waited = 0
  while ($waited -lt 8000) {
    if (Test-ServerReady -Url $healthUrl -TimeoutMs 500) {
      $ready = $true
      break
    }
    Start-Sleep -Milliseconds 200
    $waited += 200
  }
}

if (-not $ready) { exit 1 }

if (-not $ServerOnly) {
  $browser = Find-WebAppBrowser
  if ($browser) {
    Start-Process -FilePath $browser -ArgumentList "--app=$appUrl" | Out-Null
  } else {
    Start-Process $appUrl | Out-Null
  }
}
