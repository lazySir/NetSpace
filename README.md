<div align="center">
  <img src="docs/images/netspace-banner.svg" alt="NetSpace 局域网视界" width="100%">
  <p><b>Windows 10 / 11 · x64 · v2.2.0</b></p>
  <p><a href="https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Setup-x64.msi"><b>下载 Windows 安装版</b></a>　·　<a href="https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Windows-x64.zip">免安装 ZIP</a>　·　<a href="https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Demo.html">离线演示</a>　·　<a href="docs/guide.md">图文手册</a></p>
</div>

# NetSpace 局域网视界

用 3D 地图整理家里或办公室的设备。平板换了地址，只记得旧地址？从 7 天或 30 天的变化简报选中一天，输入旧地址，就能查到新地址和当时的地图。档案和历史保存在本机，无需云端账号。

[安装位置与桌面图标](#安装位置与桌面图标) · [第一次使用](#第一次使用) · [查询当天明细](#查询当天明细) · [变化简报](#变化简报) · [试用离线网页](#试用离线网页) · [更新与卸载](#检查更新与卸载) · [从源码运行](#从源码运行)

![独立窗口中的虚构网络，左边选择设备，中间转动拓扑，右边查看档案](docs/images/netspace-desktop.png)

*图中是 Windows 独立窗口里的演示数据。节点位置为模拟布局，连线表示推断的同网段关系。请只在自己拥有或获准管理的网络中使用。*

## 第一次使用

| 你想怎么用 | 选择哪个文件 | 打开方式 |
| --- | --- | --- |
| 经常在这台电脑上使用 | [Windows 安装版](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Setup-x64.msi) | 双击 MSI，选择目录和桌面快捷方式。仅为当前用户安装。 |
| 解压即用，随包带图文手册 | [免安装 ZIP](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Windows-x64.zip) | 完整解压，双击 `NetSpace.exe`。两种 Windows 版本都无需另装 Python。 |
| 先看看虚构网络 | [离线演示网页](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Demo.html) | 保存 `NetSpace-Demo.html`，用新版 Edge 或 Chrome 打开。无需启动桌面程序。 |

### 安装位置与桌面图标

1. 双击 [NetSpace-Setup-x64.msi](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Setup-x64.msi)。直接输入路径，或点 **浏览** 选择有写入权限的本地文件夹。默认是 `%LOCALAPPDATA%\NetSpace Desktop`。
2. 首次安装时 **在桌面创建 NetSpace 快捷方式** 默认不勾选。需要桌面图标就勾上。两种选择都会在开始菜单添加 NetSpace。
3. 点 **下一步** 核对设置，可以返回修改。安装完成后，向导列出 `NetSpace.exe` 的完整路径，点 **打开程序目录** 即可在资源管理器中找到它。

| 选择路径和图标 | 安装后定位程序 |
| --- | --- |
| ![示例中手动选择 D 盘的应用程序目录，并勾选桌面图标](docs/images/netspace-setup-options.png) | ![完成页列出可执行文件路径并提供打开程序目录按钮](docs/images/netspace-setup-complete.png) |

**装完忘了位置？** 在开始菜单搜索 `NetSpace`，运行后右键任务栏通知区域的图标，选 **打开程序目录**。升级时会沿用已保存的选项，也可重新选择。更换程序目录不会迁移或清空已有档案。[查看安装和卸载步骤](docs/guide.md#setup-guide)

### 第一次打开

**第一次打开桌面版**，点 **进入演示**，拖动地图、缩放或点选节点。点击 **跳过引导** 后，下次打开会直接进入工作区。需要时可在 **偏好设置** 中选择 **重看新手引导**。

![首次使用引导，列出查看节点、整理分组和添加备注的步骤](docs/images/netspace-welcome.png)

要记录自己的设备，点击 **返回真实网络**，选好网卡后手动点击 **发现设备**。在设备档案里填写别名和分组，再点 **保存档案**。首次启动不会自动开始发现。

## 变化简报

**这一周，哪天变化最多？** 打开[离线演示](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Demo.html)，点 **试用变化简报**。下图中，两周每天都有记录。本期 19 条，上期 13 条，多了 6 条。12 月 11 日有 7 条变化，点选这组柱子就能看到当天的 4 份快照和末次记录的 8 台设备。

![离线演示的两周对比。12 月 11 日有 7 条变化，12 月 12 日有记录且变化为零](docs/images/netspace-brief-sample.png)

### 回看自己的记录

1. 在桌面版的 **历史** 中选定网络，点 **变化看板 → 变化简报**。选择 **7 天** 或 **30 天**，上期取本期之前同样长的一段时间。
2. 改 **截至** 日期，或点 `‹`、`›` 翻到相邻时段。没有快照时，点 **跳到最近一次记录**。点 **今天** 回到最近一周或 30 天。
3. 点一组柱子，或用 `←` `→` 选择有记录的日期。点 **回看当天** 打开当天最后一份保留快照，查看当时的地图。

**为什么下图有 20 条和 10 条，却没说翻了一倍？** 这组虚构工作室记录里，两周各缺一天。`—` 表示没有保留记录，`0` 表示记录过但没有变化。只有两期每天都有快照，简报才会显示增减。记录频率也会影响总数。

![桌面版变化简报。两期各有 6 天记录，12 月 11 日留空，选中 12 月 13 日可回看当天](docs/images/netspace-brief.png)

### 查询当天明细

**12 月 13 日有 5 条变化，哪一台换了地址？** 在上图点 **当天明细**，选择 **地址变化**，或搜索旧地址 `192.0.2.21`。最下面一行显示，`Studio Tablet` 的地址从 `192.0.2.21` 变成了 `192.0.2.51`。

![当天的 5 条变化中有 4 条再次出现、1 条地址变化。每条都有设备时间线和当时快照入口](docs/images/netspace-day-details.png)

- 点 **设备时间线**，第一条会标出 **所选变化**，往下看更早的记录。点 **查看最新记录** 可以回到最近一次变化。
- 点 **当时快照** 打开这次变化对应的地图。一天内有多份快照时，简报上的 **回看当天** 则打开最后一份。
- 这里只读本机记录，不改变未读状态。搜索覆盖所选日期全部保留明细，每次显示 50 条。[跟着示例读懂时间线](docs/guide.md#day-guide)

### 分享前看一眼

点 **复制摘要** 得到中文文字，或点 **导出图片** 生成一张 1600 × 1000 的 PNG。两种方式都只带日期和汇总统计，不含网络名称、IP、MAC、设备名、分组或备注。下图是工作室这一周的简报导出结果。

![导出的浅色简报保留两期记录天数、每日变化与分类统计，省去窗口中的工作室名称和地址](docs/images/netspace-brief-export.png)

变化按事件条数统计，同一台设备可以贡献多条变化。快照还在、对应事件明细已清理时，无法分类的部分会单列为 **明细缺失**。[查看统计口径与快捷键](docs/guide.md#brief-guide)

> **注意**　上面的分享范围只适用于变化简报。直接截取工作区、导出 2D 分组图或发送数据库备份，都可能带上设备名称和地址。

## 检查更新与卸载

按 **Alt + 逗号**，在 **关于 NetSpace** 查看当前版本。点击 **检查更新** 才会向 GitHub 查询公开版本号。检查不上传设备档案，也不会自动下载或安装。

从 2.1.1 起，手动检查会使用 Windows 为 HTTPS 配置的普通 HTTP 代理，并遵循 GitHub 的代理例外设置。需要代理登录或自动配置脚本的环境，可以用 **打开发布页** 在浏览器中查看[版本发布页](https://github.com/lazySir/NetSpace/releases)。

<img src="docs/images/netspace-updates.png" width="420" alt="偏好设置下方的版本号、检查更新、打开发布页和重看新手引导">

升级前建议先备份本地数据，再从托盘退出旧版。安装版运行新版 MSI，便携版解压到新目录。两者默认共用 `%LOCALAPPDATA%\NetSpace\netspace.db`。选择其他安装位置不会改变这个数据路径。在 Windows 的 **设置 → 应用** 中卸载 NetSpace 会保留档案和历史。

发行文件未做代码签名。请从本项目发布页下载，可用 `Get-FileHash .\NetSpace-Setup-x64.msi -Algorithm SHA256` 与同一版本的 [SHA-256 清单](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-SHA256.txt) 核对。

## 试用离线网页

![离线网页右上方的试用变化简报入口，以及下方的虚构设备列表与 3D 视图](docs/images/netspace-site.png)

用 Edge 或 Chrome 打开 `NetSpace-Demo.html`，无需安装。点 **试用变化简报**，在 7 天和 30 天之间切换，选中 12 月 11 日，点 **当天明细**，搜索 `192.0.2.63`，就能看见虚构的客厅音箱换了地址。点 **体验 3D 演示**，搜索 `192.0.2.44` 可以在地图中找到示例设备。

页面使用固定的虚构记录，不读取本机网络或历史库。3D 组件、简报和两张功能截图均已内置，只有打开外部下载和手册链接时才需要联网。

## 窗口和托盘

| 想做什么 | 操作 |
| --- | --- |
| 收起窗口，保留本机服务 | 点击最小化。绿色图标会留在 Windows 通知区域，可能在隐藏图标里。 |
| 找回窗口 | 双击托盘图标，或再次运行同一端口的程序。 |
| 找到程序文件 | 右键托盘图标，选 **打开程序目录**。安装版和免安装版都可以用。 |
| 同时在浏览器用 | 右键托盘图标，选择 **在浏览器中打开**。两个界面共用本机数据。 |
| 完全退出 | 点击窗口右上角 ×、页面底部 **停止服务** 或托盘的 **退出并停止服务**。其他已打开的页面也会断开。 |

![Windows 托盘菜单，包含打开窗口、在浏览器中打开、打开程序目录及退出并停止服务](docs/images/netspace-tray.png)

**高分屏显示**　独立窗口会跟随所在显示器的 Windows 缩放比例调整文字和控件，3D 地图也会按屏幕像素密度重绘。调整缩放或移动窗口后，即使画面处于静止状态也能更新。超大画布会限制绘制像素，减少显存占用。[查看显示验证方法](docs/distribution.md#display-check)

独立窗口使用系统 WebView2 运行时。组件不可用时自动改用浏览器，也可运行 `NetSpace.exe --browser`。在浏览器模式下关闭标签页会保留本机服务，请用页面底部 **停止服务** 退出。使用 `--no-browser` 可只启动服务。

## 整理空间，导出分组图

点击 **2D 分组图**，按房间或用途查看整份快照（最多 256 台）。在档案里指定手机、平板、存储等图标后，普通设备的 3D 形状也会改变。拖动设备，或选中后用方向键微调。点击 **保存布局** 可在同一浏览器或桌面窗口中复用位置。**按分组重排** 会重置画布，保存后生效。调整位置不会更改档案分组。

![虚构工作室的分组视图，分为基础设施、工作室和客厅](docs/images/netspace-groups.png)

**导出高清 PNG** 会包含设备名称、地址、时间与数据来源，分享前请核对隐私。虚构演示与历史回放也可以导出。布局单独保存在当前浏览器或 WebView2 的本机存储，使用网络和设备记录标识，不进入 SQLite 备份。

## 趋势与日历

在 **变化看板** 里切到 **趋势与日历**。这里的柱高表示当天最后一份快照的设备数，日历数字表示当天所有保留快照的变化总数。点击日期回看当时的拓扑，点 **返回当前网络** 退出。底部的设备分组始终取自最近一次记录。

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
