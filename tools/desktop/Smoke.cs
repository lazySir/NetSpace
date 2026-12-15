// Included only by the QA build, connected to an isolated fixture server.
using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

internal sealed partial class Window {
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
            await core.ExecuteScriptAsync("document.getElementById('activity-open').click()");
            if (await core.ExecuteScriptAsync("document.querySelectorAll('#activity-brief [data-bar]').length === 7 && !document.querySelector('#activity-brief [data-replay]')") != "true") throw new Exception("Sample report missing");
            await core.ExecuteScriptAsync("document.querySelector('#activity [data-days=\"30\"]').click()");
            if (await core.ExecuteScriptAsync("document.querySelectorAll('#activity-brief [data-bar]').length === 30") != "true") throw new Exception("Report period did not change");
            await core.ExecuteScriptAsync("document.getElementById('activity-close').click()");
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
            File.WriteAllText("result.txt", "PASSED: demo, 7/30-day brief, tray minimize, restore event, exit");
            menu.Items[3].PerformClick();
        } catch (Exception error) { File.WriteAllText("result.txt", error.ToString()); result = 3; Close(); }
    }
}
