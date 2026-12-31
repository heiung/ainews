$ErrorActionPreference = 'Stop'

$appRoot = if ($PSScriptRoot) { $PSScriptRoot } else { Join-Path $env:LOCALAPPDATA 'AINews' }
$binDir = Join-Path $appRoot 'bin'
$dataDir = Join-Path $appRoot 'WebView2Data'
$cfgPath = Join-Path $appRoot 'app-config.json'
$icoPath = Join-Path $appRoot 'ai-news-v3.ico'
$statePath = Join-Path $appRoot 'window-state.json'
$hwndPath = Join-Path $appRoot 'window.hwnd'
$logPath = Join-Path $appRoot 'host-error.log'

if (-not (Test-Path -LiteralPath $dataDir)) {
  New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
}

$cfgJson = [System.IO.File]::ReadAllText($cfgPath, [System.Text.Encoding]::UTF8)
$cfg = $cfgJson | ConvertFrom-Json

$appId = if ($cfg.appId) { [string]$cfg.appId } else { 'AINews.DesktopApp' }
$appName = if ($cfg.appName) { [string]$cfg.appName } else { 'AI News' }
$projectDir = [string]$cfg.projectDir
$port = if ($cfg.port) { [int]$cfg.port } else { 3077 }
$portableNode = Join-Path $appRoot 'node\node.exe'
$nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
$nodePath = if ($cfg.nodePath -and (Test-Path -LiteralPath $cfg.nodePath)) {
  [string]$cfg.nodePath
} elseif (Test-Path -LiteralPath $portableNode) {
  $portableNode
} elseif ($nodeCmd -and $nodeCmd.Source -and (Test-Path -LiteralPath $nodeCmd.Source)) {
  [string]$nodeCmd.Source
} elseif (Test-Path -LiteralPath 'C:\Program Files\nodejs\node.exe') {
  'C:\Program Files\nodejs\node.exe'
} elseif (Test-Path -LiteralPath 'C:\Program Files (x86)\nodejs\node.exe') {
  'C:\Program Files (x86)\nodejs\node.exe'
} else {
  'node.exe'
}

$env:PATH = "$binDir;$env:PATH"
$coreDll = Join-Path $binDir 'Microsoft.Web.WebView2.Core.dll'
$wfDll = Join-Path $binDir 'Microsoft.Web.WebView2.WinForms.dll'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Web.Extensions
Add-Type -Path $coreDll
Add-Type -Path $wfDll

$csCode = @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

public static class AINewsNative
{
    public const int SW_RESTORE = 9;
    public const int SW_SHOW = 5;
    public const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
    public const int DWMWA_USE_IMMERSIVE_DARK_MODE_OLD = 19;
    public const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;
    public const int JobObjectExtendedLimitInformation = 9;

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern int SetCurrentProcessExplicitAppUserModelID(string AppID);

    [DllImport("user32.dll")]
    public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    public static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

    [DllImport("dwmapi.dll")]
    public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr CreateJobObjectW(IntPtr lpJobAttributes, string lpName);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool SetInformationJobObject(IntPtr hJob, int infoClass, IntPtr lpJobObjectInfo, uint cbJobObjectInfoLength);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool CloseHandle(IntPtr hObject);

    [StructLayout(LayoutKind.Sequential)]
    public struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct IO_COUNTERS
    {
        public ulong ReadOperationCount;
        public ulong WriteOperationCount;
        public ulong OtherOperationCount;
        public ulong ReadTransferCount;
        public ulong WriteTransferCount;
        public ulong OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit;
        public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed;
        public UIntPtr PeakJobMemoryUsed;
    }

    public static void EnableHiDpi()
    {
        try
        {
            if (!SetProcessDpiAwarenessContext(new IntPtr(-4)))
            {
                SetProcessDPIAware();
            }
        }
        catch
        {
            try { SetProcessDPIAware(); } catch { }
        }
    }

    public static void SetDarkTitleBar(IntPtr hwnd, bool isDark)
    {
        if (hwnd == IntPtr.Zero) return;
        int val = isDark ? 1 : 0;
        try
        {
            if (DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref val, sizeof(int)) != 0)
            {
                DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE_OLD, ref val, sizeof(int));
            }
        }
        catch { }
    }

    public static IntPtr CreateKillOnCloseJob()
    {
        IntPtr hJob = CreateJobObjectW(IntPtr.Zero, null);
        if (hJob == IntPtr.Zero) return IntPtr.Zero;

        JOBOBJECT_EXTENDED_LIMIT_INFORMATION info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

        int len = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
        IntPtr ptr = Marshal.AllocHGlobal(len);
        try
        {
            Marshal.StructureToPtr(info, ptr, false);
            if (!SetInformationJobObject(hJob, JobObjectExtendedLimitInformation, ptr, (uint)len))
            {
                CloseHandle(hJob);
                return IntPtr.Zero;
            }
        }
        finally
        {
            Marshal.FreeHGlobal(ptr);
        }
        return hJob;
    }

    public static void TryActivateExisting(string hwndFile, string title)
    {
        IntPtr hwnd = IntPtr.Zero;
        try
        {
            if (File.Exists(hwndFile))
            {
                string raw = File.ReadAllText(hwndFile, Encoding.UTF8).Trim();
                long val;
                if (long.TryParse(raw, out val))
                {
                    IntPtr cand = new IntPtr(val);
                    if (IsWindow(cand))
                    {
                        StringBuilder sb = new StringBuilder(256);
                        GetWindowText(cand, sb, sb.Capacity);
                        if (sb.ToString().IndexOf(title, StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            hwnd = cand;
                        }
                    }
                }
            }
        }
        catch { }

        if (hwnd == IntPtr.Zero)
        {
            hwnd = FindWindow(null, title);
        }

        if (hwnd != IntPtr.Zero)
        {
            if (IsIconic(hwnd))
            {
                ShowWindow(hwnd, SW_RESTORE);
            }
            else
            {
                ShowWindow(hwnd, SW_SHOW);
            }
            SetForegroundWindow(hwnd);
        }
    }
}

public class AINewsWindowState
{
    public int Width { get; set; }
    public int Height { get; set; }
    public int Left { get; set; }
    public int Top { get; set; }
    public bool HasPosition { get; set; }
    public bool Maximized { get; set; }
    public string Theme { get; set; }
}

public class AINewsAppForm : Form
{
    private readonly WebView2 _webView;
    private readonly string _appUrl;
    private readonly string _userDataDir;
    private readonly string _statePath;
    private readonly string _hwndPath;
    private readonly string _logPath;
    private readonly Process _serverProc;
    private IntPtr _jobHandle;
    private string _currentTheme;

    private static readonly Color DarkBg = Color.FromArgb(255, 10, 17, 14);
    private static readonly Color LightBg = Color.FromArgb(255, 246, 247, 246);

    public AINewsAppForm(
        string appName,
        string appUrl,
        string icoPath,
        string userDataDir,
        string statePath,
        string hwndPath,
        string logPath,
        Process serverProc,
        IntPtr jobHandle)
    {
        _appUrl = appUrl;
        _userDataDir = userDataDir;
        _statePath = statePath;
        _hwndPath = hwndPath;
        _logPath = logPath;
        _serverProc = serverProc;
        _jobHandle = jobHandle;
        _currentTheme = "dark";

        Text = appName;
        MinimumSize = new Size(400, 600);
        AutoScaleMode = AutoScaleMode.Dpi;

        if (!string.IsNullOrEmpty(icoPath) && File.Exists(icoPath))
        {
            try { Icon = new Icon(icoPath); } catch { }
        }

        AINewsWindowState saved = LoadState();
        if (saved != null && !string.IsNullOrEmpty(saved.Theme))
        {
            _currentTheme = saved.Theme == "light" ? "light" : "dark";
        }

        ApplyWindowGeometry(saved);
        Color initBg = _currentTheme == "light" ? LightBg : DarkBg;
        BackColor = initBg;

        _webView = new WebView2();
        _webView.Dock = DockStyle.Fill;
        _webView.DefaultBackgroundColor = initBg;
        Controls.Add(_webView);

        HandleCreated += OnHandleCreated;
        Shown += OnShownAsync;
        FormClosing += OnFormClosingHandler;
        FormClosed += OnFormClosedHandler;
    }

    private void OnHandleCreated(object sender, EventArgs e)
    {
        AINewsNative.SetDarkTitleBar(Handle, _currentTheme != "light");
        try
        {
            File.WriteAllText(_hwndPath, Handle.ToInt64().ToString(), Encoding.UTF8);
        }
        catch { }
    }

    private async void OnShownAsync(object sender, EventArgs e)
    {
        try
        {
            CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, _userDataDir);
            await _webView.EnsureCoreWebView2Async(env);

            CoreWebView2 core = _webView.CoreWebView2;
            core.Settings.UserAgent = core.Settings.UserAgent + " AINewsDesktop/1.0";
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.AreDevToolsEnabled = true;
            core.Settings.AreBrowserAcceleratorKeysEnabled = true;

            core.WebMessageReceived += OnWebMessageReceived;
            core.NewWindowRequested += OnNewWindowRequested;
            core.NavigationStarting += OnNavigationStarting;

            core.Navigate(_appUrl);
        }
        catch (Exception ex)
        {
            LogError("WebView2 init error: " + ex.ToString());
            MessageBox.Show(
                "Khong the khoi tao giao dien WebView2 cho AI News:\n" + ex.Message,
                "AI News",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            Close();
        }
    }

    private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            string raw = e.TryGetWebMessageAsString();
            if (string.IsNullOrEmpty(raw)) return;
            JavaScriptSerializer ser = new JavaScriptSerializer();
            Dictionary<string, object> msg = ser.Deserialize<Dictionary<string, object>>(raw);
            if (msg != null && msg.ContainsKey("type") && string.Equals(Convert.ToString(msg["type"]), "theme", StringComparison.OrdinalIgnoreCase))
            {
                string t = msg.ContainsKey("theme") ? Convert.ToString(msg["theme"]) : "dark";
                _currentTheme = t == "light" ? "light" : "dark";
                bool isDark = _currentTheme != "light";
                Color bg = isDark ? DarkBg : LightBg;
                BackColor = bg;
                _webView.DefaultBackgroundColor = bg;
                AINewsNative.SetDarkTitleBar(Handle, isDark);
            }
        }
        catch { }
    }

    private void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        OpenExternalUrl(e.Uri);
    }

    private void OnNavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (string.IsNullOrEmpty(e.Uri)) return;
        Uri parsed;
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out parsed)) return;

        if (parsed.Scheme == Uri.UriSchemeHttp || parsed.Scheme == Uri.UriSchemeHttps)
        {
            string host = parsed.Host ?? "";
            if (!host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase) &&
                !host.Equals("localhost", StringComparison.OrdinalIgnoreCase))
            {
                e.Cancel = true;
                OpenExternalUrl(e.Uri);
            }
        }
    }

    private static void OpenExternalUrl(string uri)
    {
        if (string.IsNullOrEmpty(uri)) return;
        Uri parsed;
        if (!Uri.TryCreate(uri, UriKind.Absolute, out parsed)) return;
        if (parsed.Scheme != Uri.UriSchemeHttp && parsed.Scheme != Uri.UriSchemeHttps) return;
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo(uri);
            psi.UseShellExecute = true;
            Process.Start(psi);
        }
        catch { }
    }

    private void ApplyWindowGeometry(AINewsWindowState saved)
    {
        int w = 1380;
        int h = 880;
        if (saved != null && saved.Width >= 400 && saved.Height >= 600)
        {
            w = saved.Width;
            h = saved.Height;
        }
        Size = new Size(w, h);

        bool appliedManual = false;
        if (saved != null && saved.HasPosition)
        {
            Rectangle rect = new Rectangle(saved.Left, saved.Top, w, h);
            foreach (Screen scr in Screen.AllScreens)
            {
                if (scr.WorkingArea.IntersectsWith(rect))
                {
                    StartPosition = FormStartPosition.Manual;
                    Location = new Point(saved.Left, saved.Top);
                    appliedManual = true;
                    break;
                }
            }
        }

        if (!appliedManual)
        {
            StartPosition = FormStartPosition.CenterScreen;
        }

        if (saved != null && saved.Maximized)
        {
            WindowState = FormWindowState.Maximized;
        }
    }

    private AINewsWindowState LoadState()
    {
        try
        {
            if (!File.Exists(_statePath)) return null;
            string json = File.ReadAllText(_statePath, Encoding.UTF8);
            JavaScriptSerializer ser = new JavaScriptSerializer();
            return ser.Deserialize<AINewsWindowState>(json);
        }
        catch
        {
            return null;
        }
    }

    private void SaveState()
    {
        try
        {
            Rectangle bounds = (WindowState == FormWindowState.Normal) ? Bounds : RestoreBounds;
            AINewsWindowState st = new AINewsWindowState();
            st.Width = Math.Max(400, bounds.Width);
            st.Height = Math.Max(600, bounds.Height);
            st.Left = bounds.Left;
            st.Top = bounds.Top;
            st.HasPosition = true;
            st.Maximized = (WindowState == FormWindowState.Maximized);
            st.Theme = _currentTheme;

            JavaScriptSerializer ser = new JavaScriptSerializer();
            File.WriteAllText(_statePath, ser.Serialize(st), Encoding.UTF8);
        }
        catch { }
    }

    private void OnFormClosingHandler(object sender, FormClosingEventArgs e)
    {
        SaveState();
    }

    private void OnFormClosedHandler(object sender, FormClosedEventArgs e)
    {
        try
        {
            if (File.Exists(_hwndPath)) File.Delete(_hwndPath);
        }
        catch { }

        if (_serverProc != null)
        {
            try
            {
                if (!_serverProc.HasExited)
                {
                    ProcessStartInfo tk = new ProcessStartInfo("taskkill.exe", "/PID " + _serverProc.Id + " /T /F");
                    tk.UseShellExecute = false;
                    tk.CreateNoWindow = true;
                    Process tkProc = Process.Start(tk);
                    if (tkProc != null) tkProc.WaitForExit(2500);
                }
            }
            catch { }
            try { _serverProc.Dispose(); } catch { }
        }

        if (_jobHandle != IntPtr.Zero)
        {
            try { AINewsNative.CloseHandle(_jobHandle); } catch { }
            _jobHandle = IntPtr.Zero;
        }
    }

    private void LogError(string text)
    {
        try
        {
            File.AppendAllText(_logPath, DateTime.Now.ToString("s") + " " + text + Environment.NewLine, Encoding.UTF8);
        }
        catch { }
    }
}

public static class AINewsRunner
{
    private static bool IsServerReady(string healthUrl, int timeoutMs)
    {
        try
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(healthUrl);
            req.Method = "GET";
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = timeoutMs;
            req.KeepAlive = false;
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            {
                return resp.StatusCode == HttpStatusCode.OK;
            }
        }
        catch
        {
            return false;
        }
    }

    public static int Run(
        string appId,
        string appName,
        string projectDir,
        int port,
        string nodePath,
        string icoPath,
        string userDataDir,
        string statePath,
        string hwndPath,
        string logPath)
    {
        bool createdNew;
        using (Mutex mutex = new Mutex(true, "Local\\AINewsDesktopAppMutex", out createdNew))
        {
            if (!createdNew)
            {
                AINewsNative.TryActivateExisting(hwndPath, appName);
                return 0;
            }

            AINewsNative.SetCurrentProcessExplicitAppUserModelID(appId);
            AINewsNative.EnableHiDpi();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string appUrl = "http://127.0.0.1:" + port;
            string healthUrl = appUrl + "/api/version";

            IntPtr jobHandle = AINewsNative.CreateKillOnCloseJob();
            Process serverProc = null;

            bool ready = IsServerReady(healthUrl, 600);
            if (!ready)
            {
                string serverScript = Path.Combine(projectDir, "preview_server.mjs");
                if (!File.Exists(serverScript))
                {
                    MessageBox.Show("Khong tim thay preview_server.mjs trong thu muc du an.", appName, MessageBoxButtons.OK, MessageBoxIcon.Error);
                    if (jobHandle != IntPtr.Zero) AINewsNative.CloseHandle(jobHandle);
                    return 1;
                }

                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = nodePath;
                psi.Arguments = "--watch \"" + serverScript + "\"";
                psi.WorkingDirectory = projectDir;
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                psi.EnvironmentVariables["PORT"] = port.ToString();
                psi.EnvironmentVariables["STRICT_PORT"] = "1";

                serverProc = Process.Start(psi);
                if (serverProc != null && jobHandle != IntPtr.Zero)
                {
                    try { AINewsNative.AssignProcessToJobObject(jobHandle, serverProc.Handle); } catch { }
                }

                int waited = 0;
                while (waited < 8000)
                {
                    if (IsServerReady(healthUrl, 500))
                    {
                        ready = true;
                        break;
                    }
                    Thread.Sleep(150);
                    waited += 150;
                }
            }

            if (!ready)
            {
                if (serverProc != null)
                {
                    try
                    {
                        ProcessStartInfo tk = new ProcessStartInfo("taskkill.exe", "/PID " + serverProc.Id + " /T /F");
                        tk.UseShellExecute = false;
                        tk.CreateNoWindow = true;
                        Process.Start(tk);
                    }
                    catch { }
                }
                if (jobHandle != IntPtr.Zero) AINewsNative.CloseHandle(jobHandle);
                MessageBox.Show("May chu AI News khong the khoi dong tren cong " + port + ".", appName, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }

            using (AINewsAppForm form = new AINewsAppForm(appName, appUrl, icoPath, userDataDir, statePath, hwndPath, logPath, serverProc, jobHandle))
            {
                Application.Run(form);
            }
            return 0;
        }
    }
}
'@

Add-Type -TypeDefinition $csCode -ReferencedAssemblies @(
  'System.Windows.Forms',
  'System.Drawing',
  'System.Web.Extensions',
  $coreDll,
  $wfDll
)

$exitCode = [AINewsRunner]::Run(
  $appId,
  $appName,
  $projectDir,
  $port,
  $nodePath,
  $icoPath,
  $dataDir,
  $statePath,
  $hwndPath,
  $logPath
)

try {
  $otherHosts = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue | Where-Object {
    $_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine -like '*AINewsHost.ps1*'
  }
  if (-not $otherHosts) {
    $serverScript = Join-Path $projectDir 'preview_server.mjs'
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object {
      $_.CommandLine -and ($_.CommandLine -like "*$serverScript*" -or $_.CommandLine -like '*preview_server.mjs*')
    } | ForEach-Object {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
} catch {}

exit $exitCode
