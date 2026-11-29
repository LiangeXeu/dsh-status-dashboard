# 上架清单（0.6.0）

## 包元数据

| 字段 | 值 |
| --- | --- |
| name | `dsh-status-dashboard` |
| version | `0.6.0` |
| description | 右上角入口、透明悬浮入口、按需独立仪表盘与异形皮肤工作室 |
| main | `lib/index.js` |
| client | `client.js` |
| patch | `cordis.patch.yml` |
| engines | Node.js `>=22.12.0` |
| license | DSH 仪表盘署名许可 1.0（DSAL-1.0，非 OSI） |
| runtime | Electron companion，需 `DSH_ELECTRON_PATH` 或本地运行时 |

## 0.6.0 相比 0.4.0 的变化

0.4.0 是「标题栏内嵌 HUD」。0.6.0 是**独立窗口重构版**，架构与呈现方式都换了：

1. **DSH 内只留一枚入口**。原生大块 HUD 移除，标题栏只保留右上角状态按钮。
2. **新增透明悬浮入口**。宠物式圆形入口，支持悬停摘要、点击打开、指针拖动跟随、右键菜单、状态动画。
3. **新增独立仪表盘窗口**。按需打开，六模块紧凑布局：KPI、组件、趋势、热度、话题、信息流。
4. **新增异形皮肤系统 `dshskin/2`**。窗口透明 + `clip-path` 裁切，轮廓不再是矩形。
5. **两套原创几何预设**：「清宵 · 星潮」「绮羽 · 星晶」，纯 SVG，零位图。
6. **皮肤工作室独立成窗**。图层、属性、代码、素材、安全区、撤销重做、导入导出、预设切换。
7. **信息流四标签**：全部 / HN / 插件 / AI 媒体。
8. **皮肤下拉框修复**：强制 `color-scheme: dark`，深色皮肤下不再白底白字。
9. **绮羽九宫格边框修复**：`slice` 由 32 降到 24，不再压住模块标题。
10. **数据层延续 0.5.0**：状态、热度、AI 话题、GitHub 插件、AI 媒体全部保留。

## 交付内容

- `lib/`：状态、热度、搜索、插件流、AI 媒体与桌面启动。
- `client.js`：DSH 右上角入口。
- `companion/`：透明悬浮入口、仪表盘、编辑器、共享皮肤运行时与原创预设。
- `assets/`、`cordis.patch.yml`、`LICENSE`、`NOTICE`。
- `README.md`、`MARKET.md`、`docs/PROGRESS.md`。
- `install.ps1`：可选本地安装脚本，不随 npm 运行时加载。

## 验收状态

- [x] 67 项自动化测试通过。
- [x] 全部 host、companion、preload、shared 与 renderer 脚本语法检查通过。
- [x] 真实 Electron GUI 冒烟通过。
- [x] 真实宿主冒烟模式 `npm run test:gui:real` 通过，可自动选择最新可用 bridge。
- [x] 六模块仪表盘、强制刷新与 24H/7D 趋势正确。
- [x] 六项 KPI、90 天组件历史、当前事件与全部/HN/插件/AI 媒体信息流标签齐平。
- [x] 皮肤模式移除不透明外壳，清宵/绮羽透明裁切、1600×1000 布局、九宫格素材和越界装饰正确。
- [x] 仪表盘皮肤下拉框可通过真实鼠标聚焦，皮肤加载失败会回退当前选择。
- [x] 仪表盘「皮肤编辑器」按钮可直接打开工作室。
- [x] 编辑器预设、图层添加、撤销重做正常。
- [x] 悬浮入口悬停、点击路径与指针拖动正常。
- [x] 渲染异常为 0，关闭时无 IPC 竞态错误。
- [x] 真实 DSH profile 安装与重启验证通过。

## 截图

| 文件 | 内容 |
| --- | --- |
| `docs/screenshot-dashboard-qingxiao.png` | 清宵 · 星潮仪表盘 |
| `docs/screenshot-dashboard-qiyu.png` | 绮羽 · 星晶仪表盘 |
| `docs/screenshot-editor-qiyu.png` | 皮肤工作室 |
| `docs/screenshot-launcher-hover.png` | 悬浮入口悬停摘要 |

## 发布注意

1. 插件包本身不捆绑 Electron 运行时；安装时显式提供 `DSH_ELECTRON_PATH`。
2. 公版皮肤只包含原创几何 SVG，不分发第三方背景立绘。
3. 市场兼容性列表需随 DSH 实际发布版本复核。
