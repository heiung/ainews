param(
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'AINews'),
  [int]$Port = 3077,
  [string]$NodePath = '',
  [switch]$SkipShortcuts,
  [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$projectDir = $PSScriptRoot
$desktopSrc = Join-Path $projectDir 'desktop'
$icoSrc = Join-Path $projectDir 'icons\ai-news.ico'
$binDir = Join-Path $InstallDir 'bin'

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

function Find-NodeExecutable {
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  $candidates = @(
    $NodePath,
    (Join-Path $InstallDir 'node\node.exe'),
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

function Find-AgyExecutable {
  $candidates = @(
    $env:AGY_BIN,
    $(if ($env:LOCALAPPDATA) { Join-Path $env:LOCALAPPDATA 'agy\bin\agy.exe' } else { $null })
  ) | Where-Object { $_ }
  foreach ($c in $candidates) {
    if (Test-Path -LiteralPath $c) { return $c }
  }
  $cmd = Get-Command agy -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) { return $cmd.Source }
  return $null
}

$nodePath = Find-NodeExecutable
if (-not $nodePath) {
  throw 'Node.js v20+ not found. Please install Node.js from https://nodejs.org/ and re-run this script.'
}
Write-Output ("OK Node.js: $nodePath")

$agyPath = Find-AgyExecutable
if ($agyPath) {
  Write-Output ("OK Antigravity CLI: $agyPath")
} else {
  Write-Output 'NOTE: Antigravity CLI (agy.exe) was not found yet. Install and sign in to Antigravity to generate briefings and use Q&A.'
}

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path $binDir | Out-Null

Copy-Item -LiteralPath (Join-Path $desktopSrc 'AINewsHost.ps1') -Destination (Join-Path $InstallDir 'AINewsHost.ps1') -Force
Copy-Item -LiteralPath (Join-Path $desktopSrc 'AINewsLauncher.vbs') -Destination (Join-Path $InstallDir 'AINewsLauncher.vbs') -Force
Copy-Item -LiteralPath (Join-Path $desktopSrc 'UninstallAINews.ps1') -Destination (Join-Path $InstallDir 'UninstallAINews.ps1') -Force
Copy-Item -LiteralPath $icoSrc -Destination (Join-Path $InstallDir 'ai-news-v3.ico') -Force

$cfg = [ordered]@{
  appId = 'AINews.DesktopApp'
  appName = 'AI News'
  projectDir = $projectDir
  port = $Port
  nodePath = $nodePath
}
$cfgPath = Join-Path $InstallDir 'app-config.json'
$cfgJson = $cfg | ConvertTo-Json -Depth 3
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($cfgPath, $cfgJson + "`r`n", $utf8NoBom)
Write-Output ("OK app-config.json: $cfgPath")

$coreDll = Join-Path $binDir 'Microsoft.Web.WebView2.Core.dll'
$wfDll = Join-Path $binDir 'Microsoft.Web.WebView2.WinForms.dll'
$loaderDll = Join-Path $binDir 'WebView2Loader.dll'

if (-not ((Test-Path -LiteralPath $coreDll) -and (Test-Path -LiteralPath $wfDll) -and (Test-Path -LiteralPath $loaderDll))) {
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') {
    'win-arm64'
  } elseif ($env:PROCESSOR_ARCHITECTURE -eq 'x86' -and -not $env:PROCESSOR_ARCHITEW6432) {
    'win-x86'
  } else {
    'win-x64'
  }
  $wv2Version = '1.0.2365.46'
  $nupkgUrl = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$wv2Version/microsoft.web.webview2.$wv2Version.nupkg"
  $tmpZip = Join-Path ([System.IO.Path]::GetTempPath()) ("ainews-webview2-" + [Guid]::NewGuid().ToString('N') + '.zip')
  try {
    Write-Output ("Downloading Microsoft.Web.WebView2 $wv2Version ($arch)...")
    Invoke-WebRequest -Uri $nupkgUrl -OutFile $tmpZip -UseBasicParsing
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($tmpZip)
    try {
      $entries = @(
        @{ Entry = 'lib/net45/Microsoft.Web.WebView2.Core.dll'; Dest = $coreDll },
        @{ Entry = 'lib/net45/Microsoft.Web.WebView2.WinForms.dll'; Dest = $wfDll },
        @{ Entry = "runtimes/$arch/native/WebView2Loader.dll"; Dest = $loaderDll }
      )
      foreach ($item in $entries) {
        $entry = $zip.GetEntry($item.Entry)
        if (-not $entry) {
          throw ("Missing entry in WebView2 package: " + $item.Entry)
        }
        [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $item.Dest, $true)
      }
    } finally {
      $zip.Dispose()
    }
  } finally {
    if (Test-Path -LiteralPath $tmpZip) {
      Remove-Item -LiteralPath $tmpZip -Force -ErrorAction SilentlyContinue
    }
  }
  Write-Output ("OK WebView2 runtime libraries installed to: $binDir")
} else {
  Write-Output ("OK WebView2 runtime libraries already present in: $binDir")
}

if (-not $SkipShortcuts) {
  $vbsPath = Join-Path $InstallDir 'AINewsLauncher.vbs'
  $icoPath = Join-Path $InstallDir 'ai-news-v3.ico'
  $uninstallPs1 = Join-Path $InstallDir 'UninstallAINews.ps1'
  $appId = 'AINews.DesktopApp'
  $wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
  $argsStr = '"' + $vbsPath + '"'
  $relaunchCmd = '"' + $wscript + '" "' + $vbsPath + '"'

  $desktopLnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'AI News.lnk'
  $startMenuLnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'AI News.lnk'

  $csShortcut = @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;

[ComImport]
[Guid("00021401-0000-0000-C000-000000000046")]
public class ShellLinkCom { }

[ComImport]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
[Guid("000214F9-0000-0000-C000-000000000046")]
public interface IShellLinkW
{
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszFile, int cchMaxPath, IntPtr pfd, int fFlags);
    void GetIDList(out IntPtr ppidl);
    void SetIDList(IntPtr pidl);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszName, int cchMaxName);
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszDir, int cchMaxPath);
    void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszArgs, int cchMaxPath);
    void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
    void GetHotkey(out short pwHotkey);
    void SetHotkey(short wHotkey);
    void GetShowCmd(out int piShowCmd);
    void SetShowCmd(int iShowCmd);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszIconPath, int cchIconPath, out int piIcon);
    void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, int dwReserved);
    void Resolve(IntPtr hwnd, int fFlags);
    void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
}

[StructLayout(LayoutKind.Sequential, Pack = 4)]
public struct PROPERTYKEY
{
    public Guid fmtid;
    public uint pid;
    public PROPERTYKEY(string guid, uint id)
    {
        fmtid = new Guid(guid);
        pid = id;
    }
}

[StructLayout(LayoutKind.Explicit, Size = 24)]
public struct PROPVARIANT
{
    [FieldOffset(0)] public ushort vt;
    [FieldOffset(8)] public IntPtr pwszVal;
}

[ComImport]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
[Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99")]
public interface IPropertyStore
{
    int GetCount(out uint cProps);
    int GetAt(uint iProp, out PROPERTYKEY pkey);
    int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
    int SetValue(ref PROPERTYKEY key, ref PROPVARIANT pv);
    int Commit();
}

public static class AINewsShortcutHelper
{
    [DllImport("ole32.dll")]
    private static extern int PropVariantClear(ref PROPVARIANT pvar);

    [DllImport("shell32.dll")]
    private static extern void SHChangeNotify(uint wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

    private static void SetStringProp(IPropertyStore store, PROPERTYKEY key, string val)
    {
        PROPVARIANT pv = new PROPVARIANT();
        pv.vt = 31;
        pv.pwszVal = Marshal.StringToCoTaskMemUni(val);
        try
        {
            Marshal.ThrowExceptionForHR(store.SetValue(ref key, ref pv));
        }
        finally
        {
            PropVariantClear(ref pv);
        }
    }

    public static void CreateAppShortcut(
        string lnkPath,
        string targetPath,
        string arguments,
        string workingDir,
        string iconPath,
        string description,
        string appId,
        string relaunchCommand,
        string relaunchDisplayName,
        string relaunchIcon)
    {
        IShellLinkW link = (IShellLinkW)new ShellLinkCom();
        link.SetPath(targetPath);
        link.SetArguments(arguments);
        link.SetWorkingDirectory(workingDir);
        link.SetIconLocation(iconPath, 0);
        link.SetDescription(description);

        IPropertyStore store = (IPropertyStore)link;
        PROPERTYKEY pkeyAppId = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 5);
        PROPERTYKEY pkeyRelaunchCmd = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 2);
        PROPERTYKEY pkeyRelaunchIcon = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 3);
        PROPERTYKEY pkeyRelaunchName = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 4);

        SetStringProp(store, pkeyAppId, appId);
        SetStringProp(store, pkeyRelaunchCmd, relaunchCommand);
        SetStringProp(store, pkeyRelaunchIcon, relaunchIcon);
        SetStringProp(store, pkeyRelaunchName, relaunchDisplayName);
        Marshal.ThrowExceptionForHR(store.Commit());

        IPersistFile file = (IPersistFile)link;
        file.Save(lnkPath, true);
    }

    public static string ReadAppId(string lnkPath)
    {
        IShellLinkW link = (IShellLinkW)new ShellLinkCom();
        IPersistFile file = (IPersistFile)link;
        file.Load(lnkPath, 0);
        IPropertyStore store = (IPropertyStore)link;
        PROPERTYKEY pkeyAppId = new PROPERTYKEY("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3", 5);
        PROPVARIANT pv;
        Marshal.ThrowExceptionForHR(store.GetValue(ref pkeyAppId, out pv));
        try
        {
            if (pv.vt == 31 && pv.pwszVal != IntPtr.Zero)
            {
                return Marshal.PtrToStringUni(pv.pwszVal);
            }
            return "";
        }
        finally
        {
            PropVariantClear(ref pv);
        }
    }

    public static void RefreshShell()
    {
        SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero);
    }
}
'@

  Add-Type -TypeDefinition $csShortcut

  foreach ($p in @($desktopLnk, $startMenuLnk)) {
    [AINewsShortcutHelper]::CreateAppShortcut(
      $p,
      $wscript,
      $argsStr,
      $InstallDir,
      $icoPath,
      'AI News Desktop',
      $appId,
      $relaunchCmd,
      'AI News',
      ($icoPath + ',0')
    )
    $readBack = [AINewsShortcutHelper]::ReadAppId($p)
    Write-Output ("OK shortcut: $p (AppUserModelID=$readBack)")
  }

  [AINewsShortcutHelper]::RefreshShell()

  $uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AINews'
  New-Item -Path $uninstallKey -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'DisplayName' -Value 'AI News' -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'DisplayIcon' -Value ($icoPath + ',0') -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'DisplayVersion' -Value '2.0.0' -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'Publisher' -Value 'AI News' -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'InstallLocation' -Value $InstallDir -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'UninstallString' -Value ('powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + $uninstallPs1 + '"') -PropertyType String -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $uninstallKey -Name 'EstimatedSize' -Value 1024 -PropertyType DWord -Force | Out-Null
  Write-Output 'OK registered HKCU Uninstall entry'
}

Write-Output ''
Write-Output 'AI News installation complete!'
if (-not $SkipShortcuts -and -not $NoLaunch) {
  $vbsPath = Join-Path $InstallDir 'AINewsLauncher.vbs'
  $wscript = Join-Path $env:SystemRoot 'System32\wscript.exe'
  Start-Process -FilePath $wscript -ArgumentList ('"' + $vbsPath + '"') | Out-Null
}
