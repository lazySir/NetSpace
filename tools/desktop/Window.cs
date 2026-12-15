using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// This process only displays the loopback page. Python owns the database and service.
internal sealed partial class Window : Form {
    private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(5, 9, 7) };
    private readonly NotifyIcon tray = new NotifyIcon();
    private readonly ContextMenuStrip menu = new ContextMenuStrip();
    private readonly Uri home;
    private readonly string program;
    private const int WM_DPICHANGED = 0x02E0;
    [StructLayout(LayoutKind.Sequential)]
    private struct DpiBounds { public int Left, Top, Right, Bottom; }

    private static Size WindowSize(int width, int height, float scale, Rectangle area) {
        return new Size(Math.Min((int)Math.Round(width * scale), area.Width),
                        Math.Min((int)Math.Round(height * scale), area.Height));
    }

    // The framework compiler also targets Windows builds without WinForms' newer DPI events.
    protected override void WndProc(ref Message message) {
        if (message.Msg == WM_DPICHANGED && message.LParam != IntPtr.Zero) {
            var rect = (DpiBounds)Marshal.PtrToStructure(message.LParam, typeof(DpiBounds));
            var target = Rectangle.FromLTRB(rect.Left, rect.Top, rect.Right, rect.Bottom);
            var area = Screen.FromRectangle(target).WorkingArea;
            float scale = (message.WParam.ToInt32() & 0xffff) / 96f;
            base.WndProc(ref message);
            MinimumSize = WindowSize(680, 510, scale, area);
            if (WindowState == FormWindowState.Normal) {
                target.Size = WindowSize(target.Width, target.Height, 1, area);
                target.X = Math.Max(area.Left, Math.Min(target.X, area.Right - target.Width));
                target.Y = Math.Max(area.Top, Math.Min(target.Y, area.Bottom - target.Height));
                Bounds = target;
            }
            return;
        }
        base.WndProc(ref message);
    }

    private readonly EventWaitHandle showEvent;
    private RegisteredWaitHandle registration;
    private bool hintShown;
    private int result;

    [STAThread]
    private static int Main(string[] args) {
        int port;
        if (args.Length != 2 || !Int32.TryParse(args[0], out port) || port < 1 || port > 65535) return 2;
        try {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var app = new Window(port, Path.GetFullPath(args[1]))) {
                Application.Run(app);
                return app.result;
            }
        } catch (Exception) { return 10; }
    }

    private Window(int port, string programPath) {
        program = programPath;
        home = new Uri("http://127.0.0.1:" + port + "/");
        showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\NetSpace.Show." + port);
        Text = "NetSpace   /   局域网视界";
        BackColor = Color.FromArgb(5, 9, 7);
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode = AutoScaleMode.None;
        var area = Screen.PrimaryScreen.WorkingArea;
        using (var graphics = Graphics.FromHwnd(IntPtr.Zero)) {
            float scale = graphics.DpiX / 96f;
            MinimumSize = WindowSize(680, 510, scale, area);
            Size = WindowSize(1490, 1000, scale, area);
        }
        StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(view);
        menu.Items.Add("打开 NetSpace", null, (s, e) => RestoreWindow());
        menu.Items.Add("在浏览器中打开", null, (s, e) => System.Diagnostics.Process.Start(home.AbsoluteUri));
        menu.Items.Add("打开程序目录", null, (s, e) => RevealProgram()).Name = "directory";
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出并停止服务", null, (s, e) => Close()).Name = "exit";
        tray.Icon = Icon;
        tray.Text = "NetSpace · 本机运行";
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += (s, e) => RestoreWindow();
        tray.Visible = true;
        Resize += (s, e) => {
            if (WindowState != FormWindowState.Minimized || !tray.Visible) return;
            Hide();
            tray.Text = "NetSpace · 正在后台运行";
            if (!hintShown) tray.ShowBalloonTip(3000, "NetSpace 已最小化到托盘", "双击图标恢复，右键可退出并停止服务。", ToolTipIcon.Info);
            hintShown = true;
        };
        Shown += OnShownAsync;
        FormClosed += (s, e) => {
            if (registration != null) registration.Unregister(null);
            showEvent.Dispose();
            tray.Visible = false;
            tray.Dispose();
            menu.Dispose();
        };
    }

    private void RevealProgram() {
        try {
            var explorer = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe");
            System.Diagnostics.Process.Start(explorer, "/select,\"" + program + "\"");
        } catch (System.ComponentModel.Win32Exception) {
            MessageBox.Show(this, program, "NetSpace 程序位置");
        }
    }

    private void RestoreWindow() {
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        tray.Text = "NetSpace · 本机运行";
        Activate();
    }

    private void Post(Action command) {
        try { if (IsHandleCreated && !IsDisposed) BeginInvoke(command); }
        catch (InvalidOperationException) { /* Window already closing. */ }
    }

    private async void OnShownAsync(object sender, EventArgs args) {
        registration = ThreadPool.RegisterWaitForSingleObject(showEvent, (s, timeout) => Post(RestoreWindow), null, -1, false);
        ThreadPool.QueueUserWorkItem(s => {
            try { Console.OpenStandardInput().ReadByte(); } catch (IOException) { }
            Post(Close);
        });
        try {
            string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NetSpace", "WebView2");
#if QA
            folder = Path.Combine(Environment.CurrentDirectory, "sample-profile");
#endif
            var environment = await CoreWebView2Environment.CreateAsync(null, folder);
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;
            var core = view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.NewWindowRequested += (s, e) => {
                e.Handled = true;
                const string releases = "https://github.com/lazySir/NetSpace/releases/latest";
                if (!e.IsUserInitiated || e.Uri != releases) return;
                try { System.Diagnostics.Process.Start(releases); }
                catch (System.ComponentModel.Win32Exception) {
                    MessageBox.Show(this, "请在浏览器中打开 " + releases, "NetSpace");
                }
            };
            core.NavigationStarting += (s, e) => {
                Uri target;
                e.Cancel = !Uri.TryCreate(e.Uri, UriKind.Absolute, out target) ||
                    target.Scheme != home.Scheme || target.Host != home.Host || target.Port != home.Port ||
                    target.UserInfo != "" || (target.AbsolutePath != "/" && target.AbsolutePath != "/index.html");
            };
#if QA
            core.NavigationCompleted += CheckWindow;
#endif
            core.Navigate(home.AbsoluteUri);
        } catch (Exception) {
            if (!IsDisposed) { result = 10; Close(); }
        }
    }
}
