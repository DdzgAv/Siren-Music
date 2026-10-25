# 架构说明

> 状态：M8 持久化（2026-10-25）。

## 1. 总览

```
┌──────────────────────── Browser（Vue 3 + TS）─────────────────────────┐
│ views ──► stores ──► core/player（状态机 + 队列 + 音频主时钟）          │
│                          ├── adapters/AudioEngine（<audio>）           │
│                          └── adapters/VideoEngine（<video>）           │
│                                                                       │
│ sources/                                                              │
│   ├── LocalSource ──► adapters/fs（目录句柄）                          │
│   └── HttpSource  ──► /api（BFF，M7）                                  │
└───────────────────────────────┬───────────────────────────────────────┘
                                │ 可选
                    ┌───────────▼────────────┐
                    │ BFF（Node）             │ 登录/cookie/重试/归一
                    └───────────┬────────────┘
                                │
                    ┌───────────▼────────────┐
                    │ Provider: kuGou / lx   │
                    └────────────────────────┘
```

## 2. 分层与职责

| 层 | 目录 | 职责 | 依赖规则 |
|---|---|---|---|
| 领域 | `core/` | 播放状态机、队列、音源接口与注册表、歌词解析 | **不依赖** Vue / Pinia / DOM |
| 音源 | `sources/` | 实现 `MusicSource`：本地、在线 | 只依赖 `core/source/types` 与 adapters |
| 适配 | `adapters/` | 封装浏览器差异：目录选择、音频、视频 | 可依赖 DOM |
| 服务 | `services/` | 元数据、IndexedDB 存储 | 可依赖 adapters |
| 状态 | `stores/` | UI 状态聚合 | 可依赖 core/services，不写算法 |
| 视图 | `views/` `components/` | 渲染与交互 | 只依赖 stores/components |

## 3. 关键接口

`src/core/source/types.ts`：

- `Track`：跨音源统一曲目结构（`id` = `${sourceId}:${nativeId}`）
- `MusicSource`：`init / list / getTrack / getStream / search? / refresh? / dispose?`
- `SourceCapabilities`：能力声明，UI 据此显示/隐藏功能
- `SourceContext`：注入 `storage` 与 `logger`，避免音源直接依赖全局

新增音源 = 实现接口 + `sources/index.ts` 注册，播放器不改。

## 4. 数据流（M2 目标）

```
用户点"选择文件夹"
  → adapters/fs.pickMusicDirectory()（showDirectoryPicker）
  → sources/local 扫描（worker，逐个 parseBlob）
  → libraryStore.setTracks()
  → LibraryView 渲染（虚拟列表）
  → 播放：getStream() → Blob URL → AudioEngine
```

## 5. 关键设计决策

| 决策 | 原因 |
|---|---|
| 不用 UI 组件库 | 工业风需要完全控制样式；也避免体积与主题冲突 |
| 音频用 `<audio>` 而非 Howler | 少一层黑盒，便于讲清原理与做同步 |
| 音源两层抽象（前端 `MusicSource` + 后端 `Provider`） | 换在线源只改 BFF，前端零改动 |
| 本地优先 | 在线接口受风控/版权影响，答辩演示必须可控 |
| 目录句柄存 IndexedDB | 浏览器唯一可行的持久化方式；刷新后需重新授权 |

## 6. 已实现 / 未实现

已实现：

- Vite + Vue 3 + TS + Pinia + Vue Router（history）
- 顶部导航、底部播放条、空状态、设置页
- `MusicSource` 接口、注册表、`localSource`
- 目录选择适配器（`showDirectoryPicker`，带能力检测）
- **M2：递归扫描、并发解析、元数据/封面、列表展示、扫描进度**
- **M3：AudioEngine、状态机、队列与四种模式、进度/seek、队列抽屉、快捷键、失败跳过**
- **M4：歌单与收藏（localStorage）+ 添加歌曲弹窗**
- **M5：LRC 解析与同名歌词索引、全屏歌词页、点击跳转、手动导入**
- **M6：视频片段绑定、音频主时钟同步、150ms 漂移校正、后台暂停**
- **M7：BFF（health/search/取流/歌词/扫码登录）+ HttpSource + 在线搜索页；登录态持久化**
- **M8：曲库快照（IndexedDB）+ 根目录句柄 + 重新授权与文件索引重建；队列/进度快照（localStorage）**
- Vitest 单测（format、registry、scanner 合成 WAV）、ESLint、Prettier、构建

未实现（按里程碑）：

- M2 剩余：增量索引、IndexedDB 持久化、虚拟列表
- M8：E2E、部署

## 7. 已知约束

- `showDirectoryPicker` 仅 Chromium 支持，且需 secure context（`localhost` 例外）。
- 刷新后目录授权失效，需用户手势重新授权（浏览器安全模型）。
- TypeScript 固定 5.9.x（vue-tsc 3.x 不兼容 TS 7）。
- 8080 可能与本机其他服务冲突；开发时可用 `--port 8081`。
