## NetSpace 2.2.0 · 安装位置可选，历史变化可追溯

### 选择安装位置和桌面图标

双击 `NetSpace-Setup-x64.msi`，输入路径或点 **浏览**。默认目录为 `%LOCALAPPDATA%\NetSpace Desktop`。首次安装时桌面快捷方式默认关闭，需要时勾选即可。开始菜单始终保留入口。升级时可以沿用上次保存的选择，也可以重新设置。

| 选择程序目录与快捷方式 | 安装完成后定位程序 |
| --- | --- |
| ![选择目录并勾选桌面图标的示例](https://raw.githubusercontent.com/lazySir/NetSpace/v2.2.0/docs/images/netspace-setup-options.png) | ![显示可执行文件路径和打开程序目录按钮](https://raw.githubusercontent.com/lazySir/NetSpace/v2.2.0/docs/images/netspace-setup-complete.png) |

安装完成后可点 **打开程序目录**。以后忘了放在哪，右键 Windows 通知区域的 NetSpace 图标也能找到这个选项。

### 改善高分屏清晰度

桌面窗口会跟随所在显示器的缩放比例调整。3D 地图按实际像素密度重绘，静止画面也会响应缩放变化。超大画布保留像素上限以控制显存占用。

### 从变化简报找到具体记录

进入 **历史 → 选择网络 → 变化看板 → 变化简报**，选一天，点 **当天明细**。按类型筛选，或输入当时的设备名、原地址或新地址。下图的平板从 `192.0.2.21` 换到了 `192.0.2.51`。

![虚构工作室的五条变化，最后一行为平板的地址变化](https://raw.githubusercontent.com/lazySir/NetSpace/v2.2.0/docs/images/netspace-day-details.png)

- **设备时间线** 会突出显示所选变化。点 **查看最新记录** 返回最近一次变化。
- **当时快照** 打开该事件对应的地图。简报上的 **回看当天** 打开当天最后一份保留快照。
- 查看本机历史不改变未读状态。简报文字和 PNG 仅包含汇总，直接截图可能带上设备名称和地址。
- **离线试用**　打开 `NetSpace-Demo.html`，点 **试用变化简报 → 12 月 11 日 → 当天明细**，搜索 `192.0.2.63` 查看客厅音箱的变化。示例不读取本机历史。

### 下载与升级

| 文件 | 用途 |
| --- | --- |
| `NetSpace-Setup-x64.msi` | Windows 10 / 11 x64 当前用户安装版 |
| `NetSpace-Windows-x64.zip` | 免安装版，含图文手册和离线演示，完整解压后运行 `NetSpace.exe` |
| `NetSpace-Demo.html` | 用 Edge 或 Chrome 打开的独立离线演示 |
| `NetSpace.exe` / `NetSpace-Source.zip` | 便携程序或对应版本的源码 |
| `NetSpace-SHA256.txt` | 本次发布的五个下载文件的校验清单 |

建议先备份数据并从托盘退出旧版。安装版运行新版 MSI，便携版解压到新目录。两者默认共用 `%LOCALAPPDATA%\NetSpace\netspace.db`。更换安装目录和卸载程序都会保留本地档案与历史。

Windows 发行文件未做代码签名。可运行 `Get-FileHash .\NetSpace-Setup-x64.msi -Algorithm SHA256` 与同一版本的清单对照。请仅在自己拥有或获准管理的网络中使用。

[图文首页](https://github.com/lazySir/NetSpace/tree/v2.2.0#readme) · [安装手册](https://github.com/lazySir/NetSpace/blob/v2.2.0/docs/guide.md#setup-guide) · [当天明细图解](https://github.com/lazySir/NetSpace/blob/v2.2.0/docs/guide.md#day-guide)
