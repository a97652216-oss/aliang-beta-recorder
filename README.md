# 阿良Beta-1

能录屏，能导出。MIT 许可证，素材和工程保存在本机。

## 安装与运行

需要 Node.js 22+、npm、Python 3.10+、PATH 中的 FFmpeg / FFprobe。macOS 编译采集器还需要 Xcode Command Line Tools（swiftc）；Windows 使用 Python 采集兜底或可选 C# 助手。

在仓库根目录执行（需要自行准备上述环境）：

```sh
npm ci
npm run build:mac-native  # 仅 macOS；Windows 跳过
BROWSER=none npm run build
NODE_ENV=production npm start
```

Windows PowerShell 最后一步使用 `$env:NODE_ENV='production'; npm start`。可用 `ALIANG_PYTHON_BIN` 指定 Python；完整可选配置见 [.env.example](.env.example)，应用不会自动加载该文件。

## 使用

1. 打开工作台的录制设置，选择窗口或显示器；按系统提示授予录屏权限。
2. 开始录制，结束后停止，等待素材进入工程。
3. 点击导出，选择保存路径，等待 MP4 文件写入完成。

工程默认存放于 macOS `~/Movies/ALiangBeta1` 或 Windows `~/Videos/ALiangBeta1`。不需要 API key。最小检查步骤见 [RUNNING.md](RUNNING.md)，第三方许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 已知限制

- 本次 macOS arm64 源码构建、原生采集与后端导出已单独实测；Electron 二进制缺失，桌面窗口及界面录制→导出闭环尚未验收。首次原生停止曾超时、后续两次复测通过，详见 RUNNING.md。Windows 与 Intel Mac 未做本轮真机验收；不支持 Linux 原生采集。
- 依赖本机工具和系统权限；不附带 FFmpeg、字体、语音模型或签名安装包。字幕及外部应用联动属于可选配置，不保证开箱可用。
- 引擎使用本机 5210 端口，开发页面用 5199；端口需空闲。HTTP 引擎无鉴权，仅用于本机，不应转发至网络。
