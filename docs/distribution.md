# 构建与发布 NetSpace

## Windows 发行包

在 Windows x64 上按 [README](../README.md#从源码运行) 准备 Python、PyInstaller 和 .NET Framework。运行 `./build.ps1 -OutputDirectory dist/release`。构建脚本在 `.tools/` 缓存已固定版本及 SHA-256 的 WebView2 SDK 和 WiX 3.14.1。

- `NetSpace-Setup-x64.msi` 为当前用户安装，包含程序、离线演示和许可文件。安装目录与数据目录分开，开始菜单会添加 NetSpace 快捷方式。
- `NetSpace-Windows-x64.zip` 还包含 README 和 `docs/` 图文手册。解压后请保留目录结构。
- `NetSpace-Demo.html` 可单独分发。`NetSpace.exe` 和 `NetSpace-Source.zip` 分别用于便携运行和源码构建。
- `NetSpace-SHA256.txt` 列出此次构建的五个文件及其摘要。不同机器构建的安装包可能不同，请用同一次构建生成的清单校验。

### 安装选项和升级验证

双击 MSI 使用[中文安装向导](guide.md#setup-guide)。首次安装默认写入 `%LOCALAPPDATA%\NetSpace Desktop`，仅创建开始菜单快捷方式。以下命令展示无人值守安装的参数，执行后会实际安装到当前账号，请按需调整路径。

```powershell
msiexec.exe /i .\NetSpace-Setup-x64.msi /qn 'INSTALLFOLDER=D:\应用程序\NetSpace Desktop' DESKTOPSHORTCUT=1
```

`INSTALLFOLDER` 使用可写的绝对路径。`DESKTOPSHORTCUT=1` 创建桌面图标，`DESKTOPSHORTCUT=0` 不创建。升级时省略属性会沿用当前用户已保存的选择，显式参数优先。默认数据库 `%LOCALAPPDATA%\NetSpace\netspace.db` 不随程序目录迁移。

以下检查不会把 MSI 注册到当前系统。便携版测试使用临时数据目录和虚构历史，保持设备发现关闭。

```powershell
./tools/installer_smoke.ps1 -OutputDirectory dist/release -Version 2.2.0
python tools/packaged_smoke.py --exe dist/release/NetSpace.exe --no-network --port 18766
```

推送 `main` 后，Windows 工作流先检查历史时段、当天明细、页面加载、分享字段、手动更新和离线打包。临时运行器随后验证带中文和空格的安装路径、两种桌面图标选择、升级时沿用设置与更改目录、修复、拒绝降级和卸载保留数据。只有版本标签和手动选定标签的工作流才会发布。打标签前请更新 `app.py` 中的版本、测试、README 和 `docs/release-notes.md`。

<a id="display-check"></a>

### 比较桌面窗口与浏览器的清晰度

安装本地 Chrome 和下节所列的 Playwright 后，在 Windows 桌面环境中运行以下检查。测试窗口使用虚构设备，结果和截图保存到 `artifacts/desktop-qa/`。

```powershell
./tools/build_desktop.ps1 -Output ./artifacts/desktop-qa -TestMode
python tools/desktop_smoke.py --compare-browser
node tools/ui_scene_performance.cjs
```

- **桌面实测**　测试读取窗口的 DPI 感知模式、客户区、网页视口和 3D 画布像素。本次 96 DPI 屏幕下，窗口启用 PerMonitorV2，视口为 1474 × 961。桌面画布的布局尺寸和实际绘制尺寸均为 831 × 778，同视口 Chrome 两者均为 846 × 778。Windows 滚动条占用的宽度会影响布局。
- **浏览器模拟**　检查 100%、125%、150%、175%、200% 和 250% 下的绘制像素，并确认静止视图响应缩放后停止绘制。画布受 8,294,400 像素预算和显卡纹理尺寸限制，超出时会降低绘制密度。
- **仍需实机验证**　用两台不同缩放比例的显示器拖动窗口，检查文字、节点、弹窗和最小窗口尺寸。浏览器模拟无法覆盖显卡驱动和跨屏时的 Windows 行为。

## 官网与离线演示

```powershell
python tools/build_static_demo.py --output dist/static-site
python -m http.server 8080 --bind 127.0.0.1 --directory dist/static-site
```

打开 `http://127.0.0.1:8080/` 查看网站，或直接用浏览器打开 `dist/static-site/NetSpace-Demo.html`。两种方式均使用固定的虚构数据。站点只打包演示页面、静态图片、图形模块、简报组件和许可证。用 `node tools/test_brief.cjs` 可单独验证两期统计、缺失记录与分享字段。离线版把这些资源嵌入一个 HTML 文件。

- **GitHub Pages**　仓库管理员在 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。然后在 **Actions** 中运行 **Build and deploy static demo**，或等待下一次推送 `main`。尚未启用时，工作流只构建站点并上传工件。部署状态以工作流的 **deploy** 作业和实际页面为准。
- **Vercel**　项目根目录保留 `vercel.json`，使用相同的构建命令和输出目录。需要在 Vercel 连接仓库并部署。
- **浏览器回归**　将 Playwright 安装到 `.tools/qa`，在 Windows 设置 `NETSPACE_CHROME` 指向本机 Chrome，再运行 `node tools/ui_static_demo.cjs dist/static-site` 和 `python tools/product_smoke.py`。可将 `NETSPACE_DOC_IMAGES` 指向 `artifacts/` 下的目录，避免覆盖已归档的图片。
