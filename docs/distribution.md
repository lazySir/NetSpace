# 构建与发布 NetSpace

## Windows 发行包

在 Windows x64 上按 [README](../README.md#从源码运行) 准备 Python、PyInstaller 和 .NET Framework。运行 `./build.ps1 -OutputDirectory dist/release`。构建脚本在 `.tools/` 缓存已固定版本及 SHA-256 的 WebView2 SDK 和 WiX 3.14.1。

- `NetSpace-Setup-x64.msi` 为当前用户安装，包含程序、离线演示和许可文件。安装目录与数据目录分开，开始菜单会添加 NetSpace 快捷方式。
- `NetSpace-Windows-x64.zip` 还包含 README 和 `docs/` 图文手册。解压后请保留目录结构。
- `NetSpace-Demo.html` 可单独分发。`NetSpace.exe` 和 `NetSpace-Source.zip` 分别用于便携运行和源码构建。
- `NetSpace-SHA256.txt` 列出此次构建的五个文件及其摘要。不同机器构建的安装包可能不同，请用同一次构建生成的清单校验。

运行 `./tools/installer_smoke.ps1 -OutputDirectory dist/release -Version 2.1.1` 只读检查 MSI 元数据。运行 `python tools/packaged_smoke.py --exe dist/release/NetSpace.exe --no-network --port 18766` 检查校验清单、便携包内容和隔离数据目录下的程序启动、关闭。

推送 `main` 后，Windows 工作流先检查日期范围、历史统计、页面并发加载、简报分享字段、手动更新和离线演示，再构建发行文件。随后在 GitHub 临时运行器上安装旧版测试包、升级、尝试降级并卸载，确认开始菜单、程序文件和保留数据的行为。只有版本标签和手动选定标签的工作流才会发布。打标签前请更新 `app.py` 中的版本、测试、README 和 `docs/release-notes.md`。

## 官网与离线演示

```powershell
python tools/build_static_demo.py --output dist/static-site
python -m http.server 8080 --bind 127.0.0.1 --directory dist/static-site
```

打开 `http://127.0.0.1:8080/` 查看网站，或直接用浏览器打开 `dist/static-site/NetSpace-Demo.html`。两种方式均使用固定的虚构数据。站点只打包演示页面、静态图片、图形模块、简报组件和许可证。用 `node tools/test_brief.cjs` 可单独验证两期统计、缺失记录与分享字段。离线版把这些资源嵌入一个 HTML 文件。

- **GitHub Pages**　仓库管理员在 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。然后在 **Actions** 中运行 **Build and deploy static demo**，或等待下一次推送 `main`。尚未启用时，工作流只构建站点并上传工件。部署状态以工作流的 **deploy** 作业和实际页面为准。
- **Vercel**　项目根目录保留 `vercel.json`，使用相同的构建命令和输出目录。需要在 Vercel 连接仓库并部署。
- **浏览器回归**　将 Playwright 安装到 `.tools/qa`，在 Windows 设置 `NETSPACE_CHROME` 指向本机 Chrome，再运行 `node tools/ui_static_demo.cjs dist/static-site` 和 `python tools/product_smoke.py`。可将 `NETSPACE_DOC_IMAGES` 指向 `artifacts/` 下的目录，避免覆盖已归档的图片。
