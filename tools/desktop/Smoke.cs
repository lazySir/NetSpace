// Included only by the QA build, connected to an isolated fixture server.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

internal sealed partial class Window {
    [DllImport("user32.dll")] private static extern IntPtr GetWindowDpiAwarenessContext(IntPtr window);
    [DllImport("user32.dll")] private static extern bool AreDpiAwarenessContextsEqual(IntPtr context, IntPtr expected);
    [DllImport("user32.dll")] private static extern uint GetDpiForWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern int GetAwarenessFromDpiAwarenessContext(IntPtr context);

    private async Task VerifyPixelDensity(CoreWebView2 core) {
        var context = GetWindowDpiAwarenessContext(Handle);
        var dpi = GetDpiForWindow(Handle);
        var perMonitorV2 = AreDpiAwarenessContextsEqual(context, new IntPtr(-4));
        var metrics = await core.ExecuteScriptAsync(@"(() => {
            const canvas = document.querySelector('#scene-canvas canvas');
            return {viewport:[innerWidth,innerHeight], dpr:devicePixelRatio,
                css:[canvas.clientWidth,canvas.clientHeight], pixels:[canvas.width,canvas.height]};
        })()");
        File.WriteAllText("display.json", String.Format(System.Globalization.CultureInfo.InvariantCulture,
            @"{{""dpi"":{0},""awareness"":{1},""perMonitorV2"":{2},""client"": [ {3}, {4} ],""web"":{5}}}",
            dpi, GetAwarenessFromDpiAwarenessContext(context), perMonitorV2 ? "true" : "false", view.Width, view.Height, metrics));
        if (!perMonitorV2) throw new Exception("Window uses DPI virtualization or system-only DPI");
        var check = String.Format(System.Globalization.CultureInfo.InvariantCulture, @"(() => {{
            const canvas = document.querySelector('#scene-canvas canvas');
            const close = (a,b) => Math.abs(a-b) <= 1;
            return close(devicePixelRatio*96, {0}) && close(innerWidth*devicePixelRatio, {1}) && close(innerHeight*devicePixelRatio, {2}) &&
                close(canvas.clientWidth*devicePixelRatio,canvas.width) && close(canvas.clientHeight*devicePixelRatio,canvas.height);
        }})()", dpi, view.Width, view.Height);
        if (await core.ExecuteScriptAsync(check) != "true") throw new Exception("Unexpected DPR, viewport or backing resolution: " + metrics);
    }

    private async void CheckWindow(object sender, CoreWebView2NavigationCompletedEventArgs args) {
        try {
            if (!args.IsSuccess) throw new Exception("Navigation failed: " + args.WebErrorStatus);
            var core = view.CoreWebView2;
            for (var i = 0; i < 80; ++i) {
                if (await core.ExecuteScriptAsync("!document.getElementById('scene-demo-button').hidden") == "true") break;
                await Task.Delay(150);
            }
            await core.ExecuteScriptAsync("document.getElementById('scene-demo-button').click()");
            await Task.Delay(1500);
            if (await core.ExecuteScriptAsync("document.getElementById('demo-toggle').getAttribute('aria-checked') === 'true'") != "true") throw new Exception("Demo failed to load");
            await core.ExecuteScriptAsync("if(document.querySelector('#rotate-button[aria-pressed=true]'))document.getElementById('rotate-button').click()");
            await core.ExecuteScriptAsync("document.getElementById('rotate-button').closest('section').scrollIntoView({block:'center',behavior:'instant'})");
            await Task.Delay(500);
            using (var stream = File.Create("netspace-desktop.png")) await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
            await VerifyPixelDensity(core);
            await core.ExecuteScriptAsync("document.getElementById('activity-open').click()");
            if (await core.ExecuteScriptAsync("document.querySelectorAll('#activity-brief [data-bar]').length === 7 && !document.querySelector('#activity-brief [data-replay]')") != "true") throw new Exception("Sample report missing");
            await core.ExecuteScriptAsync("document.querySelector('#activity-brief [data-details]').click()");
            if (await core.ExecuteScriptAsync("document.querySelectorAll('#day-details[open] [data-event-id]').length === 7") != "true") throw new Exception("Sample event list missing");
            await core.ExecuteScriptAsync("document.querySelector('#day-details [data-back]').click()");
            await core.ExecuteScriptAsync("document.querySelector('#activity [data-days=\"30\"]').click()");
            if (await core.ExecuteScriptAsync("document.querySelectorAll('#activity-brief [data-bar]').length === 30") != "true") throw new Exception("Report period did not change");
            await core.ExecuteScriptAsync("document.getElementById('activity-close').click()");
            if (!menu.Items.ContainsKey("directory") || !File.Exists(program) || Path.GetFileName(program) != "app.py")
                throw new Exception("Tray location does not identify the outer program");
            menu.Show(this, new System.Drawing.Point(50, 50));
            await Task.Delay(200);
            using (var bitmap = new System.Drawing.Bitmap(menu.Width, menu.Height)) {
                menu.DrawToBitmap(bitmap, new System.Drawing.Rectangle(0, 0, menu.Width, menu.Height));
                bitmap.Save("netspace-tray.png");
            }
            menu.Close();
            hintShown = true;
            WindowState = FormWindowState.Minimized;
            await Task.Delay(500);
            if (Visible || !tray.Visible) throw new Exception("Minimize failed");
            showEvent.Set();
            await Task.Delay(600);
            if (!Visible || WindowState == FormWindowState.Minimized) throw new Exception("Restore failed");
            File.WriteAllText("result.txt", "PASSED: per-monitor DPI, native drawing buffer, tray location, demo, day details, 7/30-day brief, tray minimize, restore event, exit");
            menu.Items["exit"].PerformClick();
        } catch (Exception error) { File.WriteAllText("result.txt", error.ToString()); result = 3; Close(); }
    }
}
