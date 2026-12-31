function Install-AINewsFromGitHub {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

  $InstallDir = if ($env:AINEWS_INSTALL_DIR -and $env:AINEWS_INSTALL_DIR.Trim()) {
    $env:AINEWS_INSTALL_DIR.Trim()
  } else {
    Join-Path $env:LOCALAPPDATA 'AINews'
  }
  $ZipUrl = if ($env:AINEWS_ZIP_URL -and $env:AINEWS_ZIP_URL.Trim()) {
    $env:AINEWS_ZIP_URL.Trim()
  } else {
    'https://github.com/heiung/ainews/archive/refs/heads/main.zip'
  }
  $Port = 3077
  $SkipShortcuts = ($env:AINEWS_SKIP_SHORTCUTS -eq '1')
  $NoLaunch = ($env:AINEWS_NO_LAUNCH -eq '1')
  $ForcePortableNode = ($env:AINEWS_FORCE_PORTABLE_NODE -eq '1')

  $appDir = Join-Path $InstallDir 'app'
  $nodeDir = Join-Path $InstallDir 'node'
  $portableNodeExe = Join-Path $nodeDir 'node.exe'

  function Test-Node20Plus {
    param([string]$Path)
    if (-not $Path -or -not (Test-Path -LiteralPath $Path)) { return $false }
    try {
      $majorRaw = & $Path -p "process.versions.node.split('.')[0]" 2>$null
      if ($LASTEXITCODE -ne 0) { return $false }
      $major = 0
      if ([int]::TryParse(([string]$majorRaw).Trim(), [ref]$major)) {
        return ($major -ge 20)
      }
      return $false
    } catch {
      return $false
    }
  }

  function Find-ExistingNode20Plus {
    $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
    $candidates = @(
      $portableNodeExe,
      $(if ($cmd -and $cmd.Source) { $cmd.Source } else { $null }),
      'C:\Program Files\nodejs\node.exe',
      'C:\Program Files (x86)\nodejs\node.exe',
      'D:\node.js\node.exe'
    ) | Where-Object { $_ }
    foreach ($c in $candidates) {
      if (Test-Node20Plus -Path $c) { return $c }
    }
    return $null
  }

  function Install-PortableNode22 {
    $nodeArch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') {
      'arm64'
    } elseif ($env:PROCESSOR_ARCHITECTURE -eq 'x86' -and -not $env:PROCESSOR_ARCHITEW6432) {
      'x86'
    } else {
      'x64'
    }

    $distBase = 'https://nodejs.org/dist/latest-v22.x'
    Write-Host "Node.js v20+ not found. Downloading portable Node.js v22 LTS ($nodeArch)..."
    $shasumsText = (Invoke-WebRequest -Uri "$distBase/SHASUMS256.txt" -UseBasicParsing).Content
    $pattern = "([0-9a-fA-F]{64})\s+(node-v22\.\d+\.\d+-win-$nodeArch\.zip)"
    $match = [regex]::Match($shasumsText, $pattern)
    if (-not $match.Success) {
      throw "Could not locate portable Node.js v22 zip entry for win-$nodeArch in SHASUMS256.txt."
    }

    $expectedHash = $match.Groups[1].Value.ToLowerInvariant()
    $zipName = $match.Groups[2].Value
    $tmpNodeZip = Join-Path ([System.IO.Path]::GetTempPath()) ("ainews-node-" + [Guid]::NewGuid().ToString('N') + '.zip')

    try {
      Invoke-WebRequest -Uri "$distBase/$zipName" -OutFile $tmpNodeZip -UseBasicParsing
      $actualHash = (Get-FileHash -LiteralPath $tmpNodeZip -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($actualHash -ne $expectedHash) {
        throw "SHA-256 checksum mismatch for $zipName (expected $expectedHash, got $actualHash)."
      }
      Write-Host "OK SHA-256 verified for $zipName"

      New-Item -ItemType Directory -Force -Path $nodeDir | Out-Null
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      $zip = [System.IO.Compression.ZipFile]::OpenRead($tmpNodeZip)
      try {
        $nodeEntry = $zip.Entries | Where-Object { $_.FullName -match '^[^/]+/node\.exe$' } | Select-Object -First 1
        if (-not $nodeEntry) {
          throw "node.exe was not found inside $zipName."
        }
        [System.IO.Compression.ZipFileExtensions]::ExtractToFile($nodeEntry, $portableNodeExe, $true)

        $licenseEntry = $zip.Entries | Where-Object { $_.FullName -match '^[^/]+/LICENSE$' } | Select-Object -First 1
        if ($licenseEntry) {
          [System.IO.Compression.ZipFileExtensions]::ExtractToFile($licenseEntry, (Join-Path $nodeDir 'LICENSE'), $true)
        }
      } finally {
        $zip.Dispose()
      }
    } finally {
      if (Test-Path -LiteralPath $tmpNodeZip) {
        Remove-Item -LiteralPath $tmpNodeZip -Force -ErrorAction SilentlyContinue
      }
    }

    if (-not (Test-Node20Plus -Path $portableNodeExe)) {
      throw 'Portable Node.js extraction failed verification.'
    }
    $ver = (& $portableNodeExe -v 2>$null).Trim()
    Write-Host "OK portable Node.js ready: $portableNodeExe ($ver)"
    return $portableNodeExe
  }

  Write-Output '=== AI News Windows Desktop Setup ==='

  if (-not $SkipShortcuts) {
    $serverMatch = Join-Path $appDir 'preview_server.mjs'
    Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue | Where-Object {
      $_.CommandLine -and $_.CommandLine -like '*AINewsHost.ps1*'
    } | ForEach-Object {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object {
      $_.CommandLine -and $_.CommandLine -like "*$serverMatch*"
    } | ForEach-Object {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
    Start-Sleep -Milliseconds 300
  }

  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

  $nodePath = $null
  if (-not $ForcePortableNode) {
    $nodePath = Find-ExistingNode20Plus
  }
  if ($nodePath) {
    $ver = (& $nodePath -v 2>$null).Trim()
    Write-Output "OK Node.js found: $nodePath ($ver)"
  } else {
    $nodePath = Install-PortableNode22
  }

  $runId = [Guid]::NewGuid().ToString('N')
  $tmpRepoZip = Join-Path ([System.IO.Path]::GetTempPath()) ("ainews-src-" + $runId + '.zip')
  $tmpExtract = Join-Path ([System.IO.Path]::GetTempPath()) ("ainews-extract-" + $runId)
  $dataBackup = Join-Path ([System.IO.Path]::GetTempPath()) ("ainews-data-backup-" + $runId)
  $hasDataBackup = $false
  $dataRestored = $false

  try {
    Write-Output "Downloading AI News from $ZipUrl ..."
    Invoke-WebRequest -Uri $ZipUrl -OutFile $tmpRepoZip -UseBasicParsing

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    New-Item -ItemType Directory -Force -Path $tmpExtract | Out-Null
    [System.IO.Compression.ZipFile]::ExtractToDirectory($tmpRepoZip, $tmpExtract)

    $topDirs = @(Get-ChildItem -LiteralPath $tmpExtract -Directory)
    $extractedRoot = if ($topDirs.Count -eq 1) { $topDirs[0].FullName } else { $tmpExtract }

    if (-not (Test-Path -LiteralPath (Join-Path $extractedRoot 'preview_server.mjs')) -or
        -not (Test-Path -LiteralPath (Join-Path $extractedRoot 'install_windows_app.ps1'))) {
      throw 'Downloaded archive does not contain preview_server.mjs and install_windows_app.ps1.'
    }

    $existingDataDir = Join-Path $appDir 'data'
    if (Test-Path -LiteralPath $existingDataDir) {
      Write-Output 'Backing up existing local data (history, bookmarks, Q&A)...'
      Move-Item -LiteralPath $existingDataDir -Destination $dataBackup -Force
      $hasDataBackup = $true
    }

    if (Test-Path -LiteralPath $appDir) {
      Remove-Item -LiteralPath $appDir -Recurse -Force
    }
    Move-Item -LiteralPath $extractedRoot -Destination $appDir -Force

    if ($hasDataBackup -and (Test-Path -LiteralPath $dataBackup)) {
      $destDataDir = Join-Path $appDir 'data'
      if (Test-Path -LiteralPath $destDataDir) {
        Remove-Item -LiteralPath $destDataDir -Recurse -Force
      }
      Move-Item -LiteralPath $dataBackup -Destination $destDataDir -Force
      $dataRestored = $true
      Write-Output 'OK local data restored.'
    }
  } finally {
    if ($hasDataBackup -and -not $dataRestored -and (Test-Path -LiteralPath $dataBackup)) {
      $destDataDir = Join-Path $appDir 'data'
      New-Item -ItemType Directory -Force -Path $appDir | Out-Null
      if (-not (Test-Path -LiteralPath $destDataDir)) {
        Move-Item -LiteralPath $dataBackup -Destination $destDataDir -Force -ErrorAction SilentlyContinue
      }
    }
    if (Test-Path -LiteralPath $tmpRepoZip) {
      Remove-Item -LiteralPath $tmpRepoZip -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path -LiteralPath $tmpExtract) {
      Remove-Item -LiteralPath $tmpExtract -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  $installerScript = Join-Path $appDir 'install_windows_app.ps1'
  $installerArgs = @{
    InstallDir = $InstallDir
    Port       = $Port
    NodePath   = $nodePath
  }
  if ($SkipShortcuts) { $installerArgs['SkipShortcuts'] = $true }
  if ($NoLaunch) { $installerArgs['NoLaunch'] = $true }

  & $installerScript @installerArgs

  Write-Output ''
  Write-Output ("Installed folder : $InstallDir")
  Write-Output ("App source folder: $appDir")
  if (-not $SkipShortcuts) {
    Write-Output 'Shortcuts created: Desktop & Start Menu -> "AI News"'
  }
  Write-Output 'Reminder: Make sure Antigravity is installed and signed in on this PC to scan news and use Q&A.'
}

Install-AINewsFromGitHub
