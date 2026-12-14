# EchoMusic 声波回响歌词页插件 (`echo-sonic-ripple`)

本仓库包含可直接加载到 **EchoMusic** 的歌词页皮肤插件 `echo-sonic-ripple`，以及模块化源码、自动化测试和 1:1 浏览器实时预览页。

## 目录结构

```text
echomusic-背景插件/
├── echo-plugins.json         # EchoMusic 在线插件源索引（支持客户端直接订阅安装）
├── echo-sonic-ripple/        # 最终即用 EchoMusic 插件目录（直接复制到 EchoMusic 插件目录）
│   ├── manifest.json         # EchoMusic 插件清单（lyricsPage + audioSpectrum）
│   ├── index.js              # 自包含单文件 ESM 入口（由 scripts/build-plugin.mjs 构建）
│   ├── icon.svg              # 插件管理卡片图标
│   └── README.md             # 插件使用说明
├── src/                      # 模块化源码（插件打包与预览页共用同一套核心引擎）
│   ├── palette.js            # 原视频暖琥珀色表 + 专辑封面主色提取 + 左暗右亮光场映射
│   ├── audio-engine.js       # 实时 FFT 低频鼓点瞬态检测 + 单调波纹相位积分器
│   ├── ripple-renderer.js    # WebGL2 3D 椭圆折射声波着色器 + Canvas 2D 回退
│   ├── lyric-engine.js       # 居中宋体宽字距模糊收拢动效 + 背后大字虚化重影提取
│   ├── settings.js           # 皮肤设置 Schema、归一化与 EchoMusic 校验器
│   └── plugin-entry.js       # EchoMusic Vue 皮肤组件、设置面板与壁纸帧率契约
├── preview/                  # 本地 1:1 交互预览与音频律动调试页
│   ├── index.html
│   ├── preview.js
│   └── server.mjs
├── scripts/
│   └── build-plugin.mjs      # 零依赖构建脚本：打包 src/ -> echo-sonic-ripple/index.js
├── tests/
│   └── plugin.test.mjs       # 自动化契约与视觉/音频引擎单元测试
└── install-to-echomusic.ps1  # Windows 一键部署脚本
```

## 快速开始

### 1. 安装到 EchoMusic

- **方式 A（最推荐 · 在线插件源一键安装与更新）**：
  1. 打开 **EchoMusic → 设置 → 插件管理**，点击右上角 **「插件源」**。
  2. 添加本仓库地址作为插件源：
     ```text
     https://github.com/glowing-heart/echo-sonic-ripple
     ```
  3. 在在线插件列表中找到 **「声波回响」** 点击 **安装**，并在「已安装」列表中 **启用**。
  4. 进入任意歌曲的歌词播放页，点击底部 **换肤** 图标选择 **「声波回响」** 即可生效。
- **方式 B（本地脚本一键部署）**：下载本仓库后在 PowerShell 中运行：
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\install-to-echomusic.ps1
  ```
- **方式 C（手动复制）**：打开 EchoMusic「设置 → 插件管理 → 打开目录」，将整个 `echo-sonic-ripple/` 文件夹复制进去，刷新并启用 **「声波回响」**，随后在歌词页换肤面板切换即可。

### 2. 本地 1:1 浏览器预览

```powershell
node .\preview\server.mjs
```

在浏览器打开 `http://127.0.0.1:4173/preview/index.html`：
- 可点击 **「开启 DJ 鼓点音频」** 或 **「加载本地音频/视频」** 实时体验频谱鼓点驱动效果；
- 按 `H` 键隐藏/显示底部调试栏，按 `Space` 暂停/播放。

### 3. 修改源码后重新构建与测试

```powershell
node .\scripts\build-plugin.mjs
node --test .\tests\plugin.test.mjs
```
