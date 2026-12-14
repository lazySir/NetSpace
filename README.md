<div align="center">
  <img src="docs/images/netspace-banner.svg" alt="NetSpace 局域网视界" width="100%">
  <p><b>Windows 10 / 11 · x64 · v1.27.0</b></p>
  <p><a href="https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Windows-x64.zip">下载 Windows 完整版</a>　·　<a href="https://github.com/lazySir/NetSpace/releases">所有版本</a>　·　<a href="docs/guide.md">图文手册</a></p>
</div>

# NetSpace 局域网视界

在一张可旋转的 3D 图里查看家里或办公室的设备，给它们起名，回看上次出现的时间。档案和历史记录保存在这台电脑上，无需云端账号。

![独立窗口中的虚构网络，左边选择设备，中间转动拓扑，右边查看档案](docs/images/netspace-desktop.png)

*图中是 Windows 独立窗口里的演示数据。节点位置为模拟布局，连线表示推断的同网段关系。请只在自己拥有或获准管理的网络中使用。*

## 第一次使用

1. 下载并解压 [Windows 完整包](https://github.com/lazySir/NetSpace/releases/latest/download/NetSpace-Windows-x64.zip)，双击 `NetSpace.exe`。不需要安装 Python。
2. 选择 **先看虚构演示**，用鼠标拖动、缩放，点一个节点查看详情。首次打开不会自动开始发现。
3. 返回真实网络，选好网卡后手动点击 **发现设备**。选择一条记录，填写别名和分组，点击 **保存档案**。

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

构建需要 .NET Framework 的 C# 编译器。首次构建会下载并校验固定版本 WebView2 SDK。以下命令在 `dist/` 生成便携版、含图文手册的 ZIP 和源码包，并进行不发现真实设备的检查。

```powershell
python -m pip install pyinstaller==6.20.0
python -m unittest discover -s tests -q
./build.ps1
python tools/packaged_smoke.py --exe dist/NetSpace.exe --no-network --port 18766
```

[完整图文手册与更新记录](docs/guide.md) · [第三方许可](THIRD_PARTY_NOTICES.md) · [演示站构建说明](docs/verification-static-site-2026-12-12.md)
