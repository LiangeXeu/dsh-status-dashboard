# dsh-status-dashboard 0.6.0

DeepSeek Harness 状态栏插件的**独立窗口重构版**。DSH 标题栏只保留右上角入口，仪表盘、悬浮入口与皮肤工作室均运行在独立 Electron 窗口中。

## 0.6.0 相比 0.4.0 升级了什么

0.4.0 是「标题栏内嵌 HUD」，0.6.0 换了架构：

| 能力 | 0.4.0 | 0.6.0 |
| --- | --- | --- |
| 呈现位置 | 标题栏内嵌大块 HUD | 独立 Electron 窗口，DSH 内只留一枚入口 |
| 悬浮入口 | 无 | 透明宠物式圆形入口，可拖动、右键菜单、悬停摘要 |
| 仪表盘 | 内嵌面板 | 按需打开的独立窗口，六模块紧凑布局 |
| 皮肤形态 | 矩形面板换色 | `dshskin/2` 异形：透明窗口 + `clip-path` 裁切 |
| 内置皮肤 | 深渊 / 终端 / 纸面 | 清宵 · 星潮、绮羽 · 星晶（原创几何 SVG，零位图） |
| 皮肤编辑器 | 无独立窗口 | Skin Studio 独立成窗：图层、属性、代码、素材、安全区、撤销重做、导入导出 |
| 信息流 | 单列表 | 四标签：全部 / HN / 插件 / AI 媒体 |
| 皮肤下拉框 | — | 强制 `color-scheme: dark`，深色皮肤下不再白底白字 |
| 绮羽边框 | — | 九宫格 `slice` 32 → 24，不再压住模块标题 |

数据层完整延续 0.5.0：状态、热度、AI 话题、GitHub 插件、AI 媒体全部保留。

## 功能

- **六模块仪表盘**：核心指标、组件矩阵、热度与情绪、声量趋势、热门话题、实时信息流。
- **四标签信息流**：全部 / HN / 插件 / AI 媒体。
- **透明悬浮入口**：悬停看摘要，点击打开仪表盘，拖动跟随指针，右键菜单在鼠标位置弹出。
- **异形皮肤**：窗口透明 + `clip-path` 多边形裁切，外部不是矩形壳。
- **皮肤工作室**：预设切换、图层增删、属性编辑、`dshskin/2` 代码、安全区参考线、浅色背景、撤销重做、导入导出。
- **可靠性**：宿主侧 CORS 代理、单源超时隔离、慢模块独立超时并保留旧快照、全源失败回退上次快照。

## 运行要求

- Node.js `>=22.12.0`（DSH 宿主）。
- Electron 运行时。可设置 `DSH_ELECTRON_PATH` 指向 `electron.exe`，或将运行时放在 `companion/node_modules/electron/dist/`。

## 安装

将本目录作为 DSH 插件包安装，或使用交付包中的 `install.ps1`：

```powershell
.\install.ps1 -DshHome "<你的 DSH 根目录>" -Profile "<你的 profile 名>" -ElectronPath "<electron.exe 路径>"
```

安装脚本只复制当前版本、创建版本目录 junction、备份并更新 profile 的 `package.json`，不改动其他版本。安装后重启 DSH。

## 使用

1. 点击 DSH 右上角状态按钮打开仪表盘。
2. 在仪表盘顶部切换「经典紧凑 / 清宵 / 绮羽」。
3. 点击仪表盘顶部的「皮肤编辑器」直接打开 Skin Studio。
4. 右键悬浮入口可打开仪表盘、打开皮肤工作室、隐藏或退出。
5. 拖动悬浮入口可调整位置，窗口位置自动保存。
6. 编辑器支持导入/导出 `.dshskin` 或 JSON；公版素材仅包含原创几何 SVG，第三方图片需自行确认许可。

## 截图

| 文件 | 内容 |
| --- | --- |
| `docs/screenshot-dashboard-qingxiao.png` | 清宵 · 星潮仪表盘 |
| `docs/screenshot-dashboard-qiyu.png` | 绮羽 · 星晶仪表盘 |
| `docs/screenshot-editor-qiyu.png` | 皮肤工作室 |
| `docs/screenshot-launcher-hover.png` | 悬浮入口悬停摘要 |

## 路由

宿主前缀：`/dsh-status-2417`

- `GET /summary`：官方状态摘要。
- `GET /heat`：热度、情绪、趋势、话题与信息流。
- `GET /ai-topics`：AI 话题搜索。
- `GET /github-plugins`：DSH GitHub 插件流。
- `GET /ai-feed`：AI 媒体流。
- `GET /health`：服务与快照状态。
- `POST /desktop/launch?action=dashboard|editor`：打开独立窗口。
- `POST /skin-desktop/launch`：兼容旧入口，等价于打开编辑器。

`force=1` 跳过聚合缓存；`hard=1` 同时跳过单源缓存。

## 测试

```sh
npm test
npm run check
```

真实 Electron GUI 冒烟（需要本机 Electron 运行时）：

```sh
# 默认使用本地 mock 数据，适合离线回归
npm run test:gui

# DSH 已运行时读取桥接端点，验证真实宿主链路
npm run test:gui:real
```

冒烟覆盖六模块仪表盘、强制刷新、两套皮肤、编辑器预设与撤销重做、悬浮入口悬停和拖动，并检查渲染异常。

## 许可

采用 [DSH 仪表盘署名许可 1.0](LICENSE)，不是 OSI 开源许可。分发或衍生作品必须保留 [NOTICE](NOTICE)、LICENSE 与署名。
