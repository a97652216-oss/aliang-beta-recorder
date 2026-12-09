# 最小运行说明

需要 Node.js、Python、FFmpeg / FFprobe；macOS 还需 swiftc。基础引擎仅用 Python 标准库。

```sh
npm ci
npm run build:mac-native  # 仅 macOS
BROWSER=none npm run build
NODE_ENV=production npm start
```

如果 npm 禁用了 Electron 的安装脚本，先补齐二进制（建议 Node 22 或 24）：

```sh
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js
```

应出现「阿良Beta-1」工作台。录制设置中选择整个屏幕或窗口，开始录制，停止后等待工程生成，再点击导出 MP4。首次使用请授予系统屏幕录制权限；摄像头和麦克风可不启用。通过终端启动和直接打开应用时，系统可能分别要求录屏权限，授权后需重启应用。

引擎只绑定本机回环地址，默认端口 5211；桌面主进程将同一端口传给 Python，并通过 IPC 告知页面。可覆盖为其他空闲端口：

```sh
ALIANG_ENGINE_PORT=5212 NODE_ENV=production npm start
curl http://127.0.0.1:5212/api/health
```

Windows PowerShell 使用 `$env:ALIANG_ENGINE_PORT='5212'; $env:NODE_ENV='production'; npm start`。直接运行 Python 引擎时，`--port` 优先于环境变量。应用不自动加载 .env；不要停止其他应用占用的端口，改用空闲端口即可。

本机验证（2026-12-09，macOS arm64）：依赖安装、UI / Electron 构建、原生采集器构建均退出 0；npm start 出现实际窗口「阿良Beta-1」，引擎在默认 5211 健康运行，原有 5210 服务保持不动。实际从录制窗口选择整个显示器，停止约 10 秒录制并生成工程，再点击界面导出；使用原有 Canvas 合成链路，未改编码参数。导出 MP4 为 H.264、1920×1080、30 fps、10.483 秒，完整 FFmpeg 解码退出 0。验收只将保存目标路径程序化指定到隔离目录，未替换采集、工程导入、Canvas 或 FFmpeg 编码。

先前单独原生测试首次停止曾超时，后两次原版复测及本次桌面完整录制均正常；未修改停止逻辑，不能据此保证所有环境均无偶发问题。

本地未签名目录包可用 `CSC_IDENTITY_AUTO_DISCOVERY=false npm run pack:mac:dir` 生成于 release/mac-arm64/。未签名，首次打开要右键→打开；仍需本机 Python、FFmpeg 和系统录屏权限。没有制作 DMG，也未公证。

源码检查：

```sh
python3 scripts/check-open-source-hygiene.py --history
node --test scripts/test-whiteboard-bridge.cjs scripts/test-capture-manager.cjs scripts/test-teleprompter-outline.cjs
python3 scripts/test-recording-audio.py
```
