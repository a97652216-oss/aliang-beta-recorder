# 阿良Beta 录屏 · AliangBeta Recorder

能录屏，能导出。MIT 许可证，素材和工程保存在本机。

A lightweight open-source macOS screen recorder: record your screen, export MP4. Fully local — nothing is uploaded anywhere.

## 安装与运行

需要 Node.js 22+、npm、Python 3.10+、PATH 中的 FFmpeg / FFprobe。macOS 编译采集器还需要 Xcode Command Line Tools（swiftc）；Windows 使用 Python 采集兜底或可选 C# 助手。

在仓库根目录执行（需要自行准备上述环境）：

```sh
npm ci
npm run build:mac-native  # 仅 macOS；Windows 跳过
BROWSER=none npm run build
NODE_ENV=production npm start
```

Windows PowerShell 最后一步使用 `$env:NODE_ENV='production'; npm start`。可用 `ALIANG_PYTHON_BIN` 指定 Python，`ALIANG_ENGINE_PORT` 指定本机引擎端口（默认 5211）；完整可选配置见 [.env.example](.env.example)，应用不会自动加载该文件。

## 使用

1. 打开工作台的录制设置，选择窗口或显示器；按系统提示授予录屏权限。
2. 开始录制，结束后停止，等待素材进入工程。
3. 点击导出，选择保存路径，等待 MP4 文件写入完成。

工程默认存放于 macOS `~/Movies/ALiangBeta1` 或 Windows `~/Videos/ALiangBeta1`。不需要 API key。最小检查步骤见 [RUNNING.md](RUNNING.md)，第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 已知限制

- 本次 macOS arm64 已实测桌面启动、整屏录制约 10 秒和界面导出 MP4，详见 RUNNING.md。Windows 与 Intel Mac 未做本轮真机验收；不支持 Linux 原生采集。
- 依赖本机工具和系统权限；不附带 FFmpeg、字体、语音模型或签名安装包。字幕及外部应用联动属于可选配置，不保证开箱可用。
- 引擎默认使用本机 5211 端口，可用 `ALIANG_ENGINE_PORT` 更换；开发页面用 5199。HTTP 引擎无鉴权，仅用于本机，不应转发至网络。
