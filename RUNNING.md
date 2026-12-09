# 最小运行说明

先按 README 准备依赖；基础 Python 引擎只使用标准库，无需 pip 安装。

```sh
node --version
python3 --version
ffmpeg -version
ffprobe -version
BROWSER=none npm run build
# macOS 还需：
npm run build:mac-native
NODE_ENV=production npm start
```

成功后应看到「阿良Beta-1」工作台窗口，再按 README 录制和导出一段。首次录制需要屏幕录制权限；使用麦克风/摄像头时另需对应权限。不要把 Vite 页面当成桌面程序。

本机验证（2026-12-09，macOS arm64）：UI 与 Electron TypeScript 构建退出 0；macOS 原生采集助手编译退出 0。`NODE_ENV=production BROWSER=none npm start` 退出 1，提示 `Electron failed to install correctly`；已有依赖缺少 `node_modules/electron/path.txt` 和 `dist/Electron.app`，没有出现桌面窗口。本轮按要求未安装或下载依赖；不能把源码构建通过当成桌面闭环通过。

原生采集器另行实测：只采集专用测试窗口，不采集现有用户窗口、不启用摄像头/麦克风。连续两次录制约 3 秒，均正常返回 `stopped` 并退出 0；第三次尝试的文件经 FFprobe 检查为 H.264、1280×784。使用现有 `headless_fast_export` 和未改动的默认设置导出为 H.264 MP4、1920×1080、30 fps；录制文件和导出文件均完整解码退出 0。这是原生采集和后端无界面导出验证，未验证界面所用的 Canvas 合成导出链路。首次采集曾在停止写盘时超时，保留失败记录；后续两次原版程序复测未再出现，不能据此保证该偶发问题已修复。

独立源码目录的构建复用了本机现有 node_modules，未重新下载依赖；测试后已移除临时链接。9 项 Node 单测和 1 项音频测试通过。新机器完整安装验证仍待执行。

端口排查：`curl http://127.0.0.1:5210/api/health` 应返回 `ok: true`；本次该端口已有其他服务，未停止或改写它。下一次桌面验收前需自行释放该端口。

源码检查（无需设备权限）：

```sh
python3 scripts/check-open-source-hygiene.py --history
node --test scripts/test-whiteboard-bridge.cjs scripts/test-capture-manager.cjs scripts/test-teleprompter-outline.cjs
python3 scripts/test-recording-audio.py
```

FFmpeg 等外部二进制未随本仓库分发；新机器须单独准备。发布源码无需先制作安装包。
