# NetSpace 1.19.0 择用记录与后续方向

本轮选定性能与省电作为可独立验证的改进。界面继续采用本机网页，由 Windows 程序提供数据；桌面独立窗口将在另一次迭代评估。

## 2026-12-12 静态演示和完整下载入口

- 静态站复用本项目已有 Three.js 0.187.0、OrbitControls 和抽象网络场景布局；新入口只提供固定虚构设备，没有复用会启动本机 API、轮询或检查流程的 web/app.js。
- Pages 构建把相对资源放在静态工件内，支持仓库项目站点子路径。仅发布三维演示需要的前端文件，不打包 Python 服务、本地数据库或检查模块。
- 使用 GitHub Actions 的 Pages artifact/deploy 工作流和标签触发 Windows 打包工作流。版本包运行 --no-network 冒烟检查后，上传 EXE、Windows ZIP 与源码 ZIP；授权限定在发布作业的 contents: write。
- 本仓库已随附 Three.js 与 OrbitControls 授权文件；静态站继续沿用这些文件，不增加 CDN、传感器、扫描器或其他运行依赖。第三方动作版本固定在工作流引用中，版本升级前应检查上游 action 发布说明及权限变化。

首次检查时仓库 Pages API 返回 404，说明还没有启用 Pages。首次部署前，需要仓库管理员在 Settings → Pages → Build and deployment → Source 选择 GitHub Actions；参见 GitHub 的[自定义工作流部署文档](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。未检测到 Pages 时，工作流会构建站点并跳过部署。v1.19.0 Release 后续已由 GitHub Actions 创建，最新版 Windows ZIP 下载直链检查返回 200；部署状态记录在[验证文档](verification-static-site-2026-12-12.md)。

## 2026-12-12 GitHub 一手来源

| 固定来源 | 核查内容 | 本轮取舍 |
| --- | --- | --- |
| [Three.js 官方按需绘制教程](https://github.com/mrdoob/three.js/blob/540bf9f0ec6c373477560b5d8dff2c91fae65b63/manual/pages/rendering-on-demand.html)（MIT） | 初次与变化时绘制；相机 change 与尺寸变化请求帧；启用惯性时避免 change 事件直接调用 render 导致递归 | 继续复用已提供的 Three.js 0.187.0 与 OrbitControls，安排一个待绘制帧；暂停动态时停止持续绘制，操作和数据变化使画面刷新。本轮没有升级 Three.js。 |
| [pywebview](https://github.com/r0x0r/pywebview/tree/16140684db5131b94572440d2bdec5f6b859751d)（BSD-3-Clause） | README 说明用独立本机窗口承载 HTML 界面；该主线快照的安装文档要求 Python 3.10+，Windows 还涉及 WebView2 与所选后端的运行时 | 作为下一轮独立窗口候选。当前构建使用 Python 3.8.7，需先验证运行时迁移、WebView2 缺失提示、打包与窗口关闭行为，不直接加入本次构建。 |

来源为本轮读取的提交快照，不等于最新发布版本。实际依赖版本以 THIRD_PARTY_NOTICES.md 为准。pywebview 尚未集成，没有复制其代码或资源。

## 实现边界

- “静止省电”表示暂停自动旋转和节点装饰动画，等待惯性收敛后由变化触发三维绘制；不承诺整台电脑的耗电百分比。拖动、缩放、选择、筛选、重置与尺寸变化仍可刷新。
- 复用同一页面中同时发出的相同默认 GET，完成后释放，不缓存结果。写入和授权请求各自发送。
- 设备档案、本地清理目录和工作区网络记录采用独立读取，避免新窗口等待旧窗口请求，以及清理后的新一轮操作接纳旧数据；设置保存开始和结束时均隔离旧读取。
- 从状态响应中读取已经提供的定时设置，旧响应缺少该字段时使用独立设置接口。保持跨窗口读取和数据清理版本保护。
- 不按扫描 ID 缓存整个设备档案；别名、备注、已读状态可能在不改变扫描 ID 时更新。

## 后续优先方向

1.21.0 已交付单设备活动时间线：从设备详情、历史快照设备和已保存档案打开，按网络与稳定设备记录标识在数据库筛选并分批读取。首次与最近发现来自当前档案，事件保留边界明确，图文操作见 [1.21.0 功能说明](device-timeline-1.21.0.md)。

1. 独立 Windows 窗口：复用现有黑绿界面，提供托盘与明确退出；先验证系统组件与运行时兼容性。
2. 设备识别线索解释：整理名称、厂商和已观察服务的依据与不确定性，允许用户纠正；不把线索当成实体身份结论。
3. 大档案服务端分页与检索：减少读取与传输量，保持现有模糊名称与地址匹配含义。
4. 备份检查及恢复预览：离线检查、格式和体积限制，恢复前预览，再设计原子替换与失败回滚。
5. 拓扑图片导出：标注虚构/历史/当前来源、时间、模拟位置和推断关系。
