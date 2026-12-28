<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/hero-dark.png">
    <img src="assets/readme/hero-light.png" alt="Antigravity Wallpaper Engine — 让本机动态壁纸与 iOS 液态玻璃失重悬浮于 Antigravity 2.0" width="1440">
  </picture>
</h1>

<p>
  <a href="https://github.com/mugonk/antigravity-wallpaper-engine/stargazers"><img src="https://img.shields.io/github/stars/mugonk/antigravity-wallpaper-engine?style=for-the-badge&logo=github&label=Stars&color=38bdf8&labelColor=0f172a" alt="GitHub Stars" height="24" /></a>
  <a href="https://github.com/mugonk/antigravity-wallpaper-engine/releases"><img src="https://img.shields.io/github/v/release/mugonk/antigravity-wallpaper-engine?style=for-the-badge&label=Release&color=6366f1&labelColor=0f172a" alt="GitHub Release" height="24" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10b981?style=for-the-badge&labelColor=0f172a" alt="License: MIT" height="24" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20.0.0-0ea5e9?style=for-the-badge&logo=node.js&logoColor=white&labelColor=0f172a" alt="Node.js >= 20" height="24" />
  <a href="https://github.com/elysia395/dsh-wallpaper-engine"><img src="https://img.shields.io/badge/Adapted%20from-dsh--wallpaper--engine-ec4899?style=for-the-badge&logo=github&labelColor=0f172a" alt="Upstream: dsh-wallpaper-engine" height="24" /></a>
</p>

<p>
  <a href="#start"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/nav-get-dark.png"><img src="assets/readme/nav-get-light.png" alt="快速安装" height="40"></picture></a>&nbsp;
  <a href="#showcase"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/nav-showcase-dark.png"><img src="assets/readme/nav-showcase-light.png" alt="效果展示" height="40"></picture></a>&nbsp;
  <a href="#presets"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/nav-presets-dark.png"><img src="assets/readme/nav-presets-light.png" alt="液态玻璃预设" height="40"></picture></a>&nbsp;
  <a href="#formats"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/nav-formats-dark.png"><img src="assets/readme/nav-formats-light.png" alt="支持格式" height="40"></picture></a>&nbsp;
  <a href="#faq"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/nav-faq-dark.png"><img src="assets/readme/nav-faq-light.png" alt="常见问题" height="40"></picture></a>&nbsp;
  <a href="#credits"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/nav-credits-dark.png"><img src="assets/readme/nav-credits-light.png" alt="原项目致谢" height="40"></picture></a>
</p>

</div>

> [!NOTE]
> **原项目声明**：本项目移植并深度适配自 [`elysia395/dsh-wallpaper-engine`](https://github.com/elysia395/dsh-wallpaper-engine)（`dsh-plugin-wallpaper-engine`），Scene 场景实时渲染引擎由 [`oneincase/webwallgl`](https://github.com/oneincase/webwallgl) 驱动。详细出处与完整致谢请见文末 [原项目出处与致谢](#credits) 章节。

<h2 id="showcase"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/sec-showcase-dark.png"><img src="assets/readme/sec-showcase-light.png" alt="SHOWCASE · 实机效果展示" width="1440"></picture></h2>

<div align="center">
  <a href="https://github.com/mugonk/antigravity-wallpaper-engine/raw/main/promo/antigravity-wallpaper-engine-promo-web.mp4" title="点击下载 / 观看 1080p 60FPS 完整有声宣传视频">
    <img src="promo/promo-preview.gif" alt="Antigravity Wallpaper Engine 官方宣传视频动态预览（点击观看完整 1080p 60FPS 有声版）" width="100%" />
  </a>
  <p>
    <b>🎬 官方宣传视频（40s · 1080p 60FPS · 原创液态玻璃配乐与交互音效）</b><br>
    <sub>
      <a href="https://github.com/mugonk/antigravity-wallpaper-engine/raw/main/promo/antigravity-wallpaper-engine-promo-web.mp4">⬇️ 下载 1080p60 高清有声版 (29.5 MB)</a>
      &nbsp;·&nbsp;
      <a href="https://github.com/mugonk/antigravity-wallpaper-engine/raw/main/promo/antigravity-wallpaper-engine-promo-github.mp4">⚡ 下载 720p 轻量有声版 (8.5 MB)</a>
      &nbsp;·&nbsp;
      <a href="promo/">📁 查看宣传片渲染源码</a>
    </sub>
  </p>
</div>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="assets/readme/showcase-starlight.jpg"><img src="assets/readme/showcase-starlight.jpg" alt="Antigravity 2.0 星空云海动态壁纸与冰透液态玻璃主界面" width="100%" /></a>
      <br><b>🌌 主界面实拍 · 星空云海与冰透液态玻璃</b>
      <br><sub>20px 圆角半透明侧栏、磨砂输入框与右上角 Gemini 吉祥物拉绳，与汉化插件完美共存</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="assets/readme/showcase-sunset.jpg"><img src="assets/readme/showcase-sunset.jpg" alt="Antigravity 2.0 落日壁纸与通透磨砂侧栏效果" width="100%" /></a>
      <br><b>🌇 主界面实拍 · 落日动态壁纸与背景透光</b>
      <br><sub>壁纸色彩自然漫反射穿透液态玻璃侧栏与对话输入框，保留高清晰阅读对比度</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="assets/readme/showcase-library.jpg"><img src="assets/readme/showcase-library.jpg" alt="Ctrl + Alt + W 唤起的 3 列冰透壁纸库抽屉与黑胶播放条" width="100%" /></a>
      <br><b>🎞️ 壁纸库抽屉 · 三列沉浸浏览与黑胶播放条</b>
      <br><sub>按 <code>Ctrl + Alt + W</code> 或下拉吉祥物即开，直连本机 Steam / WE 创意工坊壁纸</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="assets/readme/showcase-settings.jpg"><img src="assets/readme/showcase-settings.jpg" alt="Antigravity Wallpaper Engine 液态玻璃设置弹窗与吉祥物管理" width="100%" /></a>
      <br><b>⚙️ 完整设置弹窗 · 吉祥物切换与外观预设导入</b>
      <br><sub>支持 10 款吉祥物一键切换、自定义立绘上传、省电暂停策略与 JSON 预设导入导出</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="assets/readme/showcase-monitor.jpg"><img src="assets/readme/showcase-monitor.jpg" alt="Antigravity Wallpaper Engine 冰透液态玻璃 Bento 算力监控台" width="100%" /></a>
      <br><b>📊 算力监控台（v1.1.0 新增）· 冰透液态玻璃 Bento 视图</b>
      <br><sub>按 <code>Ctrl + Alt + M</code> 或点击左侧栏「监控台」打开，支持四时段联动趋势曲线、星轨里程碑徽章、工具排行与全会话检索</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="assets/readme/showcase-updater.jpg"><img src="assets/readme/showcase-updater.jpg" alt="Antigravity Wallpaper Engine 内置 GitHub Release 在线热更新" width="100%" /></a>
      <br><b>🔄 内置热更新（v1.1.0 新增）· GitHub Release 一键升级</b>
      <br><sub>支持自动检测新版本、SHA-256 完整性校验、失败自动回滚与免重启热重载，完整保留用户配置与壁纸库</sub>
    </td>
  </tr>
</table>

<p align="center"><sub>点击任意图片可查看原尺寸大图；以上展示基于 Antigravity 2.0 + <code>presets/agy-wallpaper-preset.json</code> 冰透晶玻方案。</sub></p>

> [!TIP]
> **v1.2.4 独立自愈快捷方式与全链路更新防掉加固 & v1.2.0–v1.2.3 核心亮点**
> - **独立快捷方式接管与四道防掉守护加固（v1.2.4）**：新增壁纸插件独立的 `scripts/sync-shortcuts.ps1` 并加固 `launch-antigravity.vbs`（自动解析系统 `node.exe` 绝对路径，彻底解除对其他插件的依赖，卸载时自动恢复原图标）；`hook.cjs` 改为同时监听 `autoUpdater.before-quit-for-update`、`before-quit` 与 `will-quit` 并检测 `pending/` 与 `installer.exe` 全部更新产物；`post-update-guard.mjs` 延长守候至 5 分钟、补齐 NSIS 卸载/临时子进程识别、增加最多 5 轮防锁干净重启校验与 `~/.antigravity-wallpaper-engine/guard.log` 诊断日志；`session-guard.mjs` 升级为主动静默补回 `app.asar` 与快捷方式；`status.mjs` 新增心跳 PID 存活检测。
> - **官方更新后防掉钩子守护加固 & 快速连切壁纸防卡死（v1.2.3）**：`before-quit` 更新守护改为优先使用系统 `node.exe` 启动，彻底避免被 NSIS 安装器或 `taskkill` 误杀；重写统一跨插件防竞态 `post-update-guard.mjs`（文件锁防冲突、等待 `app.asar` 写稳后一次性补齐汉化与壁纸双钩子、自动重同步智能快捷方式，并在安装器抢先拉起未注入进程时自动平滑重启一次）；同时重构壁纸切换管线——立即释放旧 WebWallGL iframe / 视频解码器、120ms 防抖与序列号取消、设置保存串行化与 UI 原地增量更新，并新增无头 Chromium 快速连续切壁纸回归测试。
> - **零黑闪设置弹窗、`compact` 胶囊化与全预设清透顶栏（v1.2.2）**：清除 `compact` 上下文压缩条多余直角横条仅保留悬浮液态玻璃胶囊；全部内置预设统一 `headerGlass: false` 并清理顶栏角落黑块；消除打开设置与对话框时的首帧黑闪（移除缩放双模糊动画、首帧前同步透明化导航与内层包裹）。
> - **彻底修复启动黑屏卡死问题（v1.2.1）**：修复无激活壁纸或首次启动时 `glass-engine` 触发 Chromium `DOMTokenList` 微任务死循环导致主界面黑屏无响应的严重问题；重构启动数据并行水合、全链路 `MutationObserver` 节流防重入、主进程延迟注入与 `app.whenReady()` 守护，并新增无头 Chromium 启动防卡死回归测试。
> - **DeepSeek 同款对话框底部实时统计栏（v1.2.0）**：紧贴聊天输入框正下方，实时展示当前会话的 **轮数/步数与输出速度（TPS）**、**累计 Token 与缓存命中率** 及 **上下文占用环形进度**；悬停或点击即可展开同源冰透液态玻璃浮层卡片，查看模型/工具耗时、平均 TTFT、缓存读取明细与系统提示词/工具定义/对话消息三段占比（支持一键直达监控台，可在 设置 → 扩展 独立开关）。
> - **液态玻璃全参数同步 & 景深模糊适配**：统计栏与浮层卡片完整接入光学液态玻璃公式（透明度 / 质感 / 模糊 / 边框 / 字体缩放），切预设时自动同步所有预设配套文字颜色；点开原生设置或插件弹窗时自然随背景一起 8px 虚化模糊。
> - **延续 v1.1.0 核心能力**：冰透液态玻璃 Bento 算力监控台（`Ctrl + Alt + M`，零刷新 SPA 路由跳转会话）与内置 GitHub Release 一键热更新（SHA-256 校验、自动回滚、零重启热重载）。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/bento-dark.png">
    <img src="assets/readme/bento-light.png" alt="Antigravity Wallpaper Engine 六大核心能力全景 Bento Grid" width="1440">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/mascots-dark.png">
    <img src="assets/readme/mascots-light.png" alt="内置 10 款悬浮吉祥物拉绳星轨展台（Gemini / Whale / DeepSeek / Claude / GPT / Grok / Qwen / Kimi / GLM / Phoebe）" width="1440">
  </picture>
</p>

<h2 id="formats"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/sec-formats-dark.png"><img src="assets/readme/sec-formats-light.png" alt="FORMATS · 支持的壁纸类型" width="1440"></picture></h2>

| 壁纸类型 | 渲染方式 | 支持说明 |
| :--- | :--- | :--- |
| **Scene（场景）** | 内置 [`webwallgl`](https://github.com/oneincase/webwallgl) WebGL 实时渲染 | 支持帧率上限（15/30/60 FPS）与鼠标交互，失败时自动降级，**无需 WE 后台常驻** |
| **Web（网页）** | 本地沙箱挂载 + WE API 兼容层注入 | 独立 Loopback 端口隔离 CSP，支持交互式网页壁纸与自定义属性调节 |
| **Video（视频）** | 原生视频解码与 Range 流式播放 | 支持播放倍速、静音控制、窗口隐藏/遮挡自动暂停 |
| **Picture（图片 / 幻灯片）** | 本地直读与定时交叉轮播 | 读取图片目录并按设定周期平滑切换，文件全部留在本机 |
| **自定义上传** | 本地上传 JPG / PNG / WebP / MP4 | 所有文件仅保存在本机 `~/.antigravity-wallpaper-engine/uploads/`，不外传 |
| **Application（应用）** | ❌ 不支持 | 应用型壁纸依赖外部可执行程序，扫描与轮播时会自动过滤 |

<h2 id="presets"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/sec-presets-dark.png"><img src="assets/readme/sec-presets-light.png" alt="PRESETS · 液态玻璃预设与外观分享" width="1440"></picture></h2>

本项目内置 **11 套开箱即用预设**，并额外附带作者自用的推荐预设文件，方便一键复刻同款 **冰透晶玻 + Gemini 拉绳** 观感：

| 预设文件 / 名称 | 来源 | 风格特点 |
| :--- | :--- | :--- |
| [**`presets/agy-wallpaper-preset.json`**](presets/agy-wallpaper-preset.json) | 作者自用预设 | **冰透晶玻 + Gemini 吉祥物拉绳**：青蓝高亮（`#75e6f5`）、9px 轻雾化、侧栏圆角 20px、高饱和背景增强 |
| `DeepSeek 冰透晶玻 (推荐)` / `高清原画` / `极简轻霜` / `深空冷霜` | 内置（`server/presets.mjs`） | 专为 Antigravity 2.0 布局调校的 4 套液态玻璃方案 |
| `factory-*` / `purple-mood` 等 7 套预设 | 上游（`server/upstream/presets/`） | 继承自原项目 `dsh-wallpaper-engine` 的经典外观预设 |

### 两种方式导入 `agy-wallpaper-preset.json`

1. **界面一键导入（推荐）**：在 Antigravity 中按 **`Ctrl + Alt + W`**（或下拉右上角吉祥物）打开壁纸面板 → 进入设置弹窗 → 点击 **「导入预设...」** → 选择仓库中的 [`presets/agy-wallpaper-preset.json`](presets/agy-wallpaper-preset.json) 即可立即生效并自动保存。
2. **文件目录放置**：将 [`presets/agy-wallpaper-preset.json`](presets/agy-wallpaper-preset.json) 复制到 `~/.antigravity-wallpaper-engine/presets/` 目录，重新打开面板即可在预设列表中选用。

<h2 id="start"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/sec-start-dark.png"><img src="assets/readme/sec-start-light.png" alt="QUICK START · 快速开始与安装" width="1440"></picture></h2>

### 前置条件

- **操作系统**：Windows 10 / 11
- **运行环境**：[Node.js](https://nodejs.org/) `>= 20.0.0`
- **宿主软件**：Antigravity 2.0 桌面端（可选：已安装 Steam 版 Wallpaper Engine 以自动扫描本地壁纸库）

### 三步安装

```powershell
# 1. 克隆仓库并安装依赖
git clone https://github.com/mugonk/antigravity-wallpaper-engine.git
cd antigravity-wallpaper-engine
npm install

# 2. 构建渲染层并同步到 Antigravity 插件目录
#    目标位置：~/.gemini/config/plugins/antigravity-wallpaper-engine
npm run sync

# 3. 注册开机更新守护并应用共存钩子
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\antigravity-wallpaper-engine\scripts\install.ps1"
```

> [!TIP]
> 如果运行 `install.ps1` 时提示 Antigravity 正在占用 `app.asar`，直接双击运行插件目录下的 **`scripts\应用壁纸插件并重启.cmd`**，脚本会自动关闭客户端、注入共存钩子并重新启动 Antigravity。

### 开始使用

- 按快捷键 **`Ctrl + Alt + W`**，或点击窗口右上角的 **吉祥物拉绳**，即可打开壁纸库与液态玻璃设置面板。
- 按快捷键 **`Ctrl + Alt + M`**，或点击左侧导航栏 **「监控台」**，即可打开冰透液态玻璃 Bento 算力监控台。
- 在 **设置中心 → 关于** 中可随时点击 **「检查更新」** 或一键热更新至最新 GitHub Release（自动保留配置与本地壁纸）。
- 所有设置实时原子落盘在 `~/.antigravity-wallpaper-engine/config.json`，调整滑块与配色后**即时生效，无需重启**。

<h2 id="maintain"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/sec-maintain-dark.png"><img src="assets/readme/sec-maintain-light.png" alt="MAINTAIN · 常用维护与安全卸载" width="1440"></picture></h2>

```powershell
# 检查插件运行状态、钩子共存状态与壁纸库扫描诊断
npm run status

# 运行隔离自动化校验套件（服务端接口、安全边界、ASAR 共存与卸载）
npm test

# 修改源码后重新打包渲染层并同步到插件目录
npm run sync

# 安全卸载（请先完全退出 Antigravity）
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\antigravity-wallpaper-engine\scripts\uninstall.ps1"
```

> [!IMPORTANT]
> 卸载脚本仅精准移除 `/* AGY_WE_HOOK_V1 */` 这一行引导钩子及本插件的计划任务，**完全保留 `antigravity-zh-cn` 汉化等其他插件的钩子与配置**。

<h2 id="arch"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/sec-arch-dark.png"><img src="assets/readme/sec-arch-light.png" alt="ARCHITECTURE · 目录结构与实现原理" width="1440"></picture></h2>

<details>
<summary><b>点击展开完整目录结构与工作原理说明</b></summary>

```text
antigravity-wallpaper-engine/
├── assets/                   # 插件图标、10 款吉祥物拉绳与原创液态玻璃 README 视觉素材
│   ├── logo.svg
│   ├── rope/                 # 内置 10 款吉祥物拉绳 PNG
│   └── readme/               # NumPy + Pillow 物理液态玻璃双主题渲染脚本与视觉产物
├── presets/                  # 可直接导入分享的 JSON 外观预设
│   └── agy-wallpaper-preset.json
├── runtime/                  # Electron 主进程与渲染层注入
│   ├── hook.cjs              # 主进程钩子（拉起本地服务、放行 loopback CSP、热重载）
│   ├── bundle-renderer.mjs   # 渲染层打包脚本
│   ├── renderer.bundle.js    # 打包后的渲染层产物
│   └── renderer/             # 渲染层模块化源码（壁纸层、液态玻璃、视差特效、算力监控台、设置面板）
├── scripts/                  # 安装、卸载、ASAR 共存注入、状态诊断与一键重启脚本
├── server/                   # 本地 HTTP Loopback 媒体服务（端口动态分配）
│   ├── index.mjs             # 服务入口与 API 路由
│   ├── presets.mjs           # 预设加载与用户预设持久化
│   ├── settings.mjs          # 配置校验与原子落盘
│   ├── telemetry.mjs         # 本地 SQLite 只读会话解析引擎（Token / 美元 / 工具 / 热力图）
│   ├── updater.mjs           # 内置 GitHub Release 检测、SHA-256 校验与原子热更新引擎
│   ├── upstream/             # 复用自 dsh-wallpaper-engine 的扫描/解码/代理模块
│   └── webwallgl/            # WebWallGL Scene 渲染桥接层
├── skills/                   # Antigravity 插件管理技能文档
└── test/                     # 端到端自动化校验套件
```

**工作原理简述**：
1. `scripts/patch-asar.mjs` 在 `app.asar` 入口处以独立标记写入 1 行安全引导，加载 `runtime/hook.cjs`，并自动刷新 ASAR SHA256 完整性校验头。
2. Antigravity 启动后，`hook.cjs` 在本机 `127.0.0.1` 随机端口启动媒体服务，仅针对该本地回环地址放行必要 CSP，并向界面注入 `renderer.bundle.js`。
3. 所有状态与用户配置均保存在 `~/.antigravity-wallpaper-engine/` 下，完全独立于 Agent 对话链路。

</details>

<h2 id="faq"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/sec-faq-dark.png"><img src="assets/readme/sec-faq-light.png" alt="FAQ · 常见问题" width="1440"></picture></h2>

<details>
<summary><b>1. 会和 <code>antigravity-zh-cn</code> 汉化插件冲突吗？</b></summary>

不会。本插件使用独立标记 `/* AGY_WE_HOOK_V1 */` 注入和移除钩子，运行 `npm run status` 可同时查看 `asar.wePatched` 与 `asar.zhCnPatched`，确认两者正常共存。
</details>

<details>
<summary><b>2. Antigravity 官方版本更新后壁纸消失了怎么办？</b></summary>

官方覆盖更新 `app.asar` 后，已注册的 `Antigravity-WE-AutoGuard` 守护任务会在下次登录时自动修复；您也可以随时双击 `scripts\应用壁纸插件并重启.cmd` 立即恢复。
</details>

<details>
<summary><b>3. 没有安装 Steam 版 Wallpaper Engine 也能用吗？</b></summary>

可以。打开壁纸库面板后，您可以直接上传本地图片（JPG / PNG / WebP）或视频（MP4），或在设置中指定自定义壁纸目录，所有液态玻璃、吉祥物拉绳、特效与字体功能均可正常使用。
</details>

<details>
<summary><b>4. 复杂 Scene 壁纸占用较高怎么办？</b></summary>

可在设置面板中将 **Scene 渲染帧率** 从 `60 FPS` 调低至 `30 FPS` / `15 FPS`，并保持开启 **窗口隐藏时自动暂停（`pauseOnHidden`）**，或开启失焦暂停以节省 GPU 资源。
</details>

<h2 id="credits"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/readme/sec-credits-dark.png"><img src="assets/readme/sec-credits-light.png" alt="CREDITS · 原项目出处与致谢" width="1440"></picture></h2>

本项目的诞生离不开以下优秀开源项目与社区开发者的工作，特此致以诚挚感谢 ❤️：

| 项目 | 作者 / 维护者 | 开源协议 | 在本项目中的作用 |
| :--- | :--- | :---: | :--- |
| [**`elysia395/dsh-wallpaper-engine`**](https://github.com/elysia395/dsh-wallpaper-engine) (`dsh-plugin-wallpaper-engine`) | [@elysia395](https://github.com/elysia395) 及全体贡献者 | MIT | **核心原项目出处**：本项目移植并适配自该仓库；承袭其 Steam/WE 壁纸库扫描、PKG/MP4 解析与流式服务、Web 沙箱兼容层、iOS 液态玻璃美学、经典预设与吉祥物拉绳素材 |
| [**`oneincase/webwallgl`**](https://github.com/oneincase/webwallgl) | [@oneincase](https://github.com/oneincase) | MIT | 提供浏览器端 Wallpaper Engine **Scene 场景壁纸 WebGL 实时渲染引擎** |
| [**`hongyanmo/agy-beautify`**](https://github.com/hongyanmo/agy-beautify) | [@hongyanmo](https://github.com/hongyanmo) | MIT | 提供 Antigravity 2.0 本地 SQLite 会话解析（Protobuf `gen_metadata` / `steps`）与 GitHub Release 热更新架构参考 |

> 如果这个插件对您有帮助，也请顺手前往原项目 [**elysia395/dsh-wallpaper-engine**](https://github.com/elysia395/dsh-wallpaper-engine) 与 [**oneincase/webwallgl**](https://github.com/oneincase/webwallgl) 点一颗 ⭐ Star 支持原作者！

---

<div align="center">
  <p>
    本项目代码遵循 <a href="LICENSE">MIT License</a> 开源协议发布，完整保留上游原项目版权与许可声明。<br>
    壁纸、角色与字体素材的版权归各自原作者所有，再分发或商用前请自行核对相应授权。
  </p>
  <sub>Adapted for Antigravity 2.0 with ❤️ · Powered by <a href="https://github.com/elysia395/dsh-wallpaper-engine">dsh-wallpaper-engine</a> &amp; <a href="https://github.com/oneincase/webwallgl">webwallgl</a></sub>
</div>
