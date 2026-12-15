## NetSpace 2.1.1 · 变化简报与手动更新修复

**本次修复**　使用 Windows 手动配置的 HTTP 代理时，**偏好设置 → 检查更新** 现在可以通过代理查询 GitHub 版本号，并遵循代理例外设置。只有点击按钮时才查询，不自动下载或安装。若旧版无法联网检查，可直接从下方下载安装包升级。

### 体验 2.1 系列的变化简报

打开 **历史 → 选择网络 → 变化看板**，就能看到过去 7 天或 30 天的变化。选择截止日期即可回顾更早的时段。点击柱子，再点 **回看当天**，打开当天最后一份保留快照。

![使用虚构数据的七天简报，两周每天都有记录，本期比上期多六条变化](https://raw.githubusercontent.com/lazySir/NetSpace/v2.1.1/docs/images/netspace-brief-sample.png)

- **看懂缺失记录**　`0` 表示有记录且没有变化，`—` 表示没有保留快照。只有两期每天都有记录时才显示增减。超过保留范围的事件会标为“明细缺失”。
- **分享统计**　复制中文摘要，或在本机导出 1600 × 1000 的 PNG。简报不含网络名称、IP、MAC、设备名、备注或分组。直接截取工作区或导出 2D 分组图时仍需检查隐私。
- **先试一遍**　桌面演示和独立 HTML 都提供 7 天与 30 天的虚构简报。此版本也修复了连续刷新时页面偶尔加载不完整的问题。

### 下载与升级

| 文件 | 适用场景 |
| --- | --- |
| `NetSpace-Setup-x64.msi` | Windows 10 / 11 x64 当前用户安装，从开始菜单启动。 |
| `NetSpace-Windows-x64.zip` | 免安装版，含图文手册和离线演示。完整解压后运行 `NetSpace.exe`。 |
| `NetSpace-Demo.html` | 仅体验示例，用 Edge 或 Chrome 打开，无需安装或读取本机网络。 |
| `NetSpace.exe` / `NetSpace-Source.zip` | 单独下载便携程序或对应版本的源码。 |

升级前建议备份本机数据，并从托盘退出旧版。安装版运行新版 MSI，便携版请解压到新目录。两者默认共用 `%LOCALAPPDATA%\NetSpace` 下的档案和历史。

Windows 发行文件未做代码签名。可运行 `Get-FileHash .\NetSpace-Setup-x64.msi -Algorithm SHA256`，与同一版本的 `NetSpace-SHA256.txt` 对照。请仅在自己拥有或获准管理的网络中使用。

[图文首页](https://github.com/lazySir/NetSpace/tree/v2.1.1#readme) · [简报操作手册](https://github.com/lazySir/NetSpace/blob/v2.1.1/docs/guide.md#brief-guide)
