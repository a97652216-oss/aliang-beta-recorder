# 第三方素材与许可清单

核对日期：2026-12-09；本仓库由已清理的候选源码逐文件白名单复制并独立初始化历史。主项目 [MIT](./LICENSE) 仅覆盖本项目有权授权的内容。以下区分源码中实际存在的素材、只引用名称的系统字体、以及待确认内容。

## 字体（没有随仓库分发的字体文件）

入口：`src/design-tokens.css:24-29`、`src/engine/compositor.ts` 的 Canvas 字体栈。以下各行均只调用本机已安装字体；缺失时系统回退，不下载字库。**本清单不授权从本机提取、复制或打包任何字库。**

| 字体/别名 | 来源 | 许可与分发状态 |
|---|---|---|
| MiSans | [小米 MiSans](https://hyperos.mi.com/font/)；本机可选安装 | 本库未保存该安装版本的授权文本；字库不可分发，待单独确认 |
| SF Pro Text | [Apple Fonts](https://developer.apple.com/fonts/) / macOS | 系统字体，适用 Apple 字体许可；本库不分发字库 |
| SF Pro Display | Apple Fonts / macOS | 同上 |
| PingFang SC | macOS | 系统安装许可；本库不分发字库 |
| Hiragino Sans GB | macOS | 系统安装许可；本库不分发字库 |
| Segoe UI Variable Text | [Microsoft 字体目录](https://learn.microsoft.com/en-us/typography/font-list/) / Windows | 系统安装许可；本库不分发字库 |
| Microsoft YaHei | Microsoft 字体目录 / Windows | 系统安装许可；本库不分发字库 |
| SF Mono | Apple Fonts / macOS | 系统字体许可；本库不分发字库 |
| SFMono-Regular | SF Mono 的字体名别名 / macOS | 同上 |
| Cascadia Mono | [Microsoft Cascadia Code](https://github.com/microsoft/cascadia-code) / 本机安装 | 本库未保存安装版本及授权文本；本库不分发字库 |
| Menlo | macOS | 系统安装许可；本库不分发字库 |
| Consolas | Microsoft 字体目录 / Windows | 系统安装许可；本库不分发字库 |

`-apple-system`、`BlinkMacSystemFont`、`system-ui`、`ui-monospace`、`sans-serif`、`monospace` 是系统/浏览器字体选择器，不是附带的字体资产。

## 图标

| 项目与实际位置 | 来源 | 许可、证据与处置 |
|---|---|---|
| Lucide React 0.511.0，`src/components/**` 的导入 | [Lucide](https://github.com/lucide-icons/lucide/tree/0.511.0/packages/lucide-react)，锁文件与安装包一致 | ISC；其中 Feather 派生部分适用 MIT。已保留本版本许可证及 Feather MIT 声明，见文末 |
| 应用图标 `assets/icon.svg` | 本仓库原创矢量 | 主项目 MIT；不含外链或嵌入字体 |
| `assets/icon.png` | 上述 SVG，经 `scripts/build-icons.cjs` 渲染 | 同源派生产物，MIT |
| `assets/icon.icns` | 上述 PNG，经 `sips` / `iconutil` 生成 | 同上 |
| `assets/icon.ico` | 上述 PNG，经脚本写入 ICO 容器 | 同上 |
| `src/components/StudioMark.tsx` | 复用 `assets/icon.svg` | 同上 |
| `src/components/IonBadge.tsx` 的 28 个徽标 | 已替换为锁定的 `lucide-react@0.511.0` 组件；保留旧 ID 兼容调用 | ISC / Feather MIT；不再包含旧内嵌路径 |

Lucide 图标均通过 npm 包导入，适用下方 ISC / Feather MIT 许可。

```text
AlertTriangle, Captions, Check, CheckCircle2, ChevronDown, ChevronLeft,
ChevronRight, Crosshair, Download, EyeOff, FileText, FileUp, FolderOpen,
Layers, Link2, Lock, Monitor, MousePointer2, Network, PanelRight, Pause,
Pin, Play, Plus, Radio, Redo2, RefreshCw, RotateCcw, Scissors, ScrollText,
Send, ShieldCheck, SkipBack, SkipForward, Sparkles, Square, Trash2, Type,
Undo2, Unlock, Upload, X, ZoomIn, ZoomOut
```

## 音效、图片与模板

| 逐项素材/模板 | 实际来源 | 许可与处置 |
|---|---|---|
| 背景音乐、音效、提示音 | 当前检出树无 MP3/WAV/OGG/M4A 等附带音频资源；录音来自用户采集 | 无待声明的附带第三方音效；用户录音不因项目 MIT 自动获授权 |
| 演示视频/音频 | `engine/project_store.py:create_demo_project` 用 FFmpeg 色块/正弦合成 | 生成逻辑为主项目 MIT，无附带外采视频或音频；FFmpeg 许可见下 |
| `aurora-night` 壁纸 | `src/engine/compositor.ts:WALLPAPERS` 颜色数组，Canvas 渐变 | 本项目代码生成，MIT；没有图片文件 |
| `cobalt-mist` 壁纸 | 同上 | 同上 |
| `obsidian-gold` 壁纸 | 同上 | 同上 |
| `emerald-studio` 壁纸 | 同上 | 同上 |
| `sunset-amber` 壁纸 | 同上 | 同上 |
| `default` 布局预设 | `src/store/useStudioStore.ts:DEFAULT_PRESETS` | 本项目参数对象，MIT |
| `pip-corner` 布局预设 | 同上 | 同上 |
| `portrait-shorts` 布局预设 | 同上 | 同上 |
| `clean-screen` 布局预设 | 同上 | 同上 |
| `title` 文字叠加模板、章节/字幕样式 | `engine/project_store.py`、`src/engine/compositor.ts` | 本项目代码，MIT；文字所用字体仍受上表边界约束 |
| 默认主题及 8 个配色预设 | `src/components/Appearance.tsx`、`src/design-tokens.css`；预设为 `ember-hollow`、`foil-ledger`、`limelit-loom`、`midnight-flyer`、`moss-podium`、`riso-tillback`、`stompbox-gig`、`wobble-drops` | 本地参数；共用下面的设计系统底座，MIT |
| 阿良设计规范样式底座 v3.1（文件头版本） | `src/design-tokens.css`；[aliang-design-system](https://github.com/a97652216-oss/aliang-design-system) | 2026-12-08 读取上游 LICENSE 为 MIT，已保留原文；旧文件没有记录具体上游提交，未改样式 |

## 外部工具与运行依赖

| 项目 | 来源与许可 | 分发边界 |
|---|---|---|
| React / React DOM 19.3.1 | [React](https://github.com/facebook/react)，MIT；版本由锁文件固定 | npm 安装，保留对应安装包 LICENSE；下方附当前文本 |
| Zustand 5.1.0 | [Zustand](https://github.com/pmndrs/zustand)，MIT | 同上 |
| Electron 35.7.5 | [Electron](https://github.com/electron/electron)，MIT，另含 Chromium/Node 等第三方声明 | 发行包必须保留 Electron 自带 `LICENSE` / `LICENSES.chromium.html`；本轮仅构建源码，未制作发行包 |
| FFmpeg / FFprobe | [FFmpeg 许可说明](https://www.ffmpeg.org/legal.html)：LGPL-2.1-or-later；启用 GPL 组件时整份 FFmpeg 适用 GPL | 通过本机 PATH 调用，本库不附带其二进制。当前验证机的 7.1 带 `--enable-gpl`，不得把该二进制当 MIT 资产附送 |
| faster-whisper / NumPy / Whisper 模型 | 可选本机字幕依赖；[faster-whisper](https://github.com/SYSTRAN/faster-whisper)、[NumPy](https://numpy.org/)、[Whisper](https://github.com/openai/whisper) | 本库未附带软件包或模型权重，未锁定可选安装版本。再分发前需按实际版本补依赖和模型许可；不能据本项目 MIT 分发模型 |
| 手写白板 / Koda | 用户另行安装的可选独立软件 | 仅做联动，不附送外部应用或素材；其许可不由本仓库授予 |

## 公开范围与仍不能分发的内容

本仓库仅包含白名单源码和应用自有图标；不包含历史截图、真实录制、旧 ZIP、旧徽标内嵌路径、原仓 Git 历史、依赖目录或构建产物。依赖版本与许可清单见 [THIRD_PARTY_DEPENDENCIES.md](THIRD_PARTY_DEPENDENCIES.md)。npm 依赖由各自包分发，安装/再分发时须保留其许可证；主项目 MIT 不替代依赖许可证。

系统/可选字体只按名称调用，不附带 12 个字体名及别名对应的字库；外部 FFmpeg、Whisper 模型和独立应用也不随源码分发。若以后打包外部依赖，须按实际版本核对其许可，不能使用本项目 MIT 替代。

## 保留的许可原文

原文按读取/安装时的版本保存；不使用当前网站年份替换已安装包的版权信息。

### Lucide React 0.511.0 — ISC

```text
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

### 阿良设计规范 — MIT

```text
MIT License

Copyright (c) 2026 a97652216-oss

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### React 19.3.1 / React DOM 19.3.1 — MIT

```text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Zustand 5.1.0 — MIT

```text
MIT License

Copyright (c) 2019 Paul Henschel

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Feather 派生图标 — MIT

来源：https://lucide.dev/license （Feather 部分）

```text
MIT License

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

