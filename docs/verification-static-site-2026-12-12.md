# NetSpace 静态演示与下载工作流验证

验证日期：2026-12-12。静态网页的设备、地址、筛选、选中和场景关系全部使用测试固定的虚构数据；浏览器只请求本机静态服务器。未执行真实局域网发现、设备连接或攻击。

## 静态站

- python tools/build_static_demo.py --output artifacts/static-site 成功生成独立站点工件。
- node tools/ui_static_demo.cjs artifacts/static-site 通过：模拟 /NetSpace/ Pages 仓库子路径、加载本地 Three.js WebGL 场景、展示 9 个虚构设备和 8 条示意连线、名称/地址搜索、设备选中、空结果、视角重置和动态开关。
- 同一浏览器检查确认 320 px 窄屏页面无水平溢出；所有资源请求均来自站点同源地址，没有 API、跨域资源或页面错误。
- 构建静态工件只含 index.html、专属演示 CSS/JS、共用 scene.js、本地 Three.js/OrbitControls 资源和 Three.js 许可证。不复制本机服务、API 客户端、数据库或发现/检查模块。
- 生成的桌面和 320 px 截图：[桌面图](images/netspace-static-demo.png)、[窄屏图](images/netspace-static-demo-320.png)。

## 仓库回归与发布边界

- python -m unittest discover -s tests -q：131 项通过。
- 推送 main 后 Pages 工作流构建成功；仓库 Pages API 和页面地址仍返回 404。仓库管理员需先在 Settings → Pages → Build and deployment → Source 选择 GitHub Actions，之后工作流才会执行部署。
- 推送 v1.19.0 标签后 Windows Release 工作流成功；GitHub Release 包含 Windows ZIP、EXE 和源码 ZIP。最新版 Windows ZIP 下载链接跟随重定向后返回 HTTP 200。
- 远端验证只用 HEAD 请求，不把二进制下载到本机；测试记录保留在本文件与 GitHub Actions 运行历史中。

本记录仅覆盖静态演示构建与浏览器测试、现有 Python 回归和本次 Release 发布。Pages 首次公开部署仍待仓库设置；这些检查不构成软件无漏洞的保证。
