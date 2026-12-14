<div align="center">
  <img src="docs/images/netspace-banner.svg" alt="NetSpace 局域网视界" width="100%">
  <p><b>Windows 10 / 11 · x64 · v2.0.0</b></p>
  <p><a href="https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Setup-x64.msi"><b>下载 Windows 安装版</b></a>　·　<a href="https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Windows-x64.zip">免安装 ZIP</a>　·　<a href="https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Demo.html">离线演示</a>　·　<a href="docs/guide.md">图文手册</a></p>
</div>

# NetSpace 局域网视界

在一张可旋转的 3D 图里查看家里或办公室的设备，给它们起名，回看上次出现的时间。档案和历史记录保存在这台电脑上，无需云端账号。

![独立窗口中的虚构网络，左边选择设备，中间转动拓扑，右边查看档案](docs/images/netspace-desktop.png)

*图中是 Windows 独立窗口里的演示数据。节点位置为模拟布局，连线表示推断的同网段关系。请只在自己拥有或获准管理的网络中使用。*

## 第一次使用

| 你想怎么用 | 选择哪个文件 | 打开方式 |
| --- | --- | --- |
| 经常在这台电脑上使用 | [Windows 安装版](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Setup-x64.msi) | 双击 MSI，根据提示安装，再从开始菜单打开 NetSpace。仅为当前用户安装。 |
| 解压即用，随包带图文手册 | [免安装 ZIP](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Windows-x64.zip) | 完整解压，双击 `NetSpace.exe`。两种 Windows 版本都无需另装 Python。 |
| 先看看虚构网络 | [离线演示网页](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Demo.html) | 保存 `NetSpace-Demo.html`，用新版 Edge 或 Chrome 打开。无需启动桌面程序。 |

**第一次打开桌面版**，点 **进入演示**，拖动地图、缩放或点选节点。点击 **跳过引导** 后，下次打开会直接进入工作区。需要时可在 **偏好设置** 中选择 **重看新手引导**。

![首次使用引导，列出查看节点、整理分组和添加备注的步骤](docs/images/netspace-welcome.png)

要记录自己的设备，点击 **返回真实网络**，选好网卡后手动点击 **发现设备**。在设备档案里填写别名和分组，再点 **保存档案**。首次启动不会自动开始发现。

## 检查更新与卸载

按 **Alt + 逗号**，在 **关于 NetSpace** 查看当前版本。点击 **检查更新** 才会向 GitHub 查询公开版本号。检查不上传设备档案，也不会自动下载或安装。网络暂时不可用时，可稍后重试或直接查看[版本发布页](https://github.com/lazySir/NetSpace/releases)。

<img src="docs/images/netspace-updates.png" width="420" alt="偏好设置下方的版本号、检查更新、打开发布页和重看新手引导">

升级前建议先备份本地数据，再从托盘退出旧版。安装版运行新版 MSI，便携版解压到新目录。两者默认共用 `%LOCALAPPDATA%\NetSpace` 下的档案和历史。程序安装到 `%LOCALAPPDATA%\NetSpace Desktop`。在 Windows 的 **设置 → 应用** 中卸载 NetSpace 会保留档案和历史。

发行文件未做代码签名。请从本项目发布页下载，可用 `Get-FileHash .\NetSpace-Setup-x64.msi -Algorithm SHA256` 与同一版本的 [SHA-256 清单](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-SHA256.txt) 核对。

## 试用离线网页

![NetSpace 官网演示，展示 Windows 下载入口、虚构设备列表与 3D 视图](docs/images/netspace-site.png)

下载的 HTML 已内置演示数据、3D 组件和两张功能截图。点 **体验 3D 演示**，搜索 `192.0.2.44` 试试。页面不读取你的网络。往下可以切换 **按房间整理设备** 和 **回看最近 30 天** 的示例截图。外部下载和手册链接需要联网。

## 窗口和托盘

| 想做什么 | 操作 |
| --- | --- |
| 收起窗口，保留本机服务 | 点击最小化。绿色图标会留在 Windows 通知区域，可能在隐藏图标里。 |
| 找回窗口 | 双击托盘图标，或再次运行同一端口的程序。 |
| 同时在浏览器用 | 右键托盘图标，选择 **在浏览器中打开**。两个界面共用本机数据。 |
| 完全退出 | 点击窗口右上角 ×、页面底部 **停止服务** 或托盘的 **退出并停止服务**。其他已打开的页面也会断开。 |

![Windows 托盘菜单，包含打开窗口、在浏览器中打开及退出并停止服务](docs/images/netspace-tray.png)

独立窗口使用系统 WebView2 运行时。组件不可用时自动改用浏览器，也可运行 `NetSpace.exe --browser`。在浏览器模式下关闭标签页会保留本机服务，请用页面底部 **停止服务** 退出。使用 `--no-browser` 可只启动服务。

## 整理空间，导出分组图

点击 **2D 分组图**，按房间或用途查看整份快照（最多 256 台）。在档案里指定手机、平板、存储等图标后，普通设备的 3D 形状也会改变。拖动设备，或选中后用方向键微调。点击 **保存布局** 可在同一浏览器或桌面窗口中复用位置。**按分组重排** 会重置画布，保存后生效。调整位置不会更改档案分组。

![虚构工作室的分组视图，分为基础设施、工作室和客厅](docs/images/netspace-groups.png)

**导出高清 PNG** 会包含设备名称、地址、时间与数据来源，分享前请核对隐私。虚构演示与历史回放也可以导出。布局单独保存在当前浏览器或 WebView2 的本机存储，使用网络和设备记录标识，不进入 SQLite 备份。

## 看过去一周或一个月的变化

从 **历史** 选定网络，点击 **变化看板**。柱高是当天最后一次记录到的设备数，日历数字是当天所有保留快照的变化总数。点击日期回看当时的拓扑，点 **返回当前网络** 退出回看。下图使用虚构的工作室记录。

![30 天设备趋势、变化日历和最近一次设备分组](docs/images/netspace-activity.png)

## 用图标和标签整理设备

在右侧 **设备档案** 里输入分类，选一个图标，再加上“设计、共享”这样的标签。点击 **保存档案**，在左侧搜索“共享”即可找到对应设备。分类和图标可随时改回，历史快照保留当时的资料。

<img src="docs/images/netspace-profile.png" width="245" alt="虚构绘图板的档案，已选择平板图标并填写设计和共享标签">

## 找回一台曾经出现过的设备

从 **查看已保存设备** 搜索名称或分组，打开 **设备活动时间线**。即使本次没看到它，也能读到保留的首次和最近发现记录。下图展示了同一设备更换地址后的记录。

<img src="docs/images/netspace-device-timeline.png" width="550" alt="虚构设备时间线，显示地址变化和再次发现">

“本次未见”不能证明设备已离线。每个网络最多保留 500 份快照和 2,000 条变化事件，记录不足以推断持续在线时间。[时间线图文指南](docs/device-timeline-1.21.0.md)

## 检查备份文件

点击底部 **检查备份 → 选择备份文件**，选择不超过 128 MB 的 NetSpace 数据库。核对网络、档案、快照和变化事件的数量。检查在本机临时副本上进行，结束后清理副本。当前支持只读预览，不提供覆盖式恢复。

![虚构工作室备份的文件完整性、表结构和记录数预览](docs/images/netspace-backup-preview.png)

打开 **查看已保存设备** 时，每页只读取 50 条。点击 **加载下一页** 继续浏览。首次搜索或筛选会按页读取剩余档案，以便在本机完整检索。

## 设置工作区

用 **Alt + 逗号** 打开偏好设置，可选松林绿、深海蓝或琥珀色。专注布局会收起顶部统计卡片，保留运行状态。主题、布局和主界面语言保存在当前浏览器或桌面窗口的数据目录中。英文覆盖常用导航和基础操作，详细提示和部分弹窗仍为中文。

<img src="docs/images/netspace-preferences.png" width="460" alt="深海蓝主题中的语言、布局和快捷键设置">

按 `/` 搜索设备，`Alt + M` 切换动态效果，`Alt + R` 重置视角。编辑文字或打开弹窗时不会触发这些快捷键。

## 管理本地记录

- **历史与变化**　比较同一网络的两次快照，按事件类型筛选变化，导出 CSV。桌面提醒需要主动授权。
- **备份与清理**　备份会包含设备地址、备注和设置，请妥善保存。清理网络前请核对记录数量，操作无法撤销。
- **隐私**　服务仅监听 `127.0.0.1`，默认数据库在 `%LOCALAPPDATA%\NetSpace\netspace.db`。WebView2 使用单独的 `WebView2` 子目录。导出文件独立于数据库。

![两次虚构快照的差异，按新增、地址变化和本次未见分类](docs/images/netspace-history-comparison.png)

## 从源码运行

在 Windows x64 上准备 Python 3.8 或更高版本，执行以下命令。跳过第一行即可使用浏览器模式。

```powershell
./tools/build_desktop.ps1
python app.py
```

在 Windows x64 的 PowerShell 中构建，需要 .NET Framework 的 C# 编译器。第一次构建会下载并校验指定版本的 WebView2 SDK 和 WiX。输出目录 `dist/` 包含 MSI、便携 EXE、完整 ZIP、离线网页、源码包和校验清单。下面的打包检查不会启动真实设备发现。

```powershell
python -m pip install pyinstaller==6.20.0
python -m unittest discover -s tests -q
./build.ps1
python tools/packaged_smoke.py --exe dist/NetSpace.exe --no-network --port 18766
```

[完整图文手册与更新记录](docs/guide.md) · [第三方许可](THIRD_PARTY_NOTICES.md) · [发布与演示站构建说明](docs/distribution.md)
