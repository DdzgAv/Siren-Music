# AGENTS.md

> 给 AI 编码代理（Codex 等）的项目说明书。**开始任何改动前，先读完本文件和 `需求文档.md` 的相关章节。**

## 项目是什么

`web-music-player`：基于 Web 的多音源音乐播放器（毕业设计）。

- 技术栈：Vue 3 + TypeScript + Vite + Pinia
- 形态：纯前端，开发端口 `8080`
- 音源：本地文件夹（P0）+ 在线源（P1，经 BFF）
- 视觉：纯白底 + 明日方舟工业风（方括号、刻线、黑色大字）
- 当前阶段：**M6 视频 + M7 在线音源**（本地曲库、播放、歌单、歌词、视频时间轴、在线搜索/登录已通）

## 命令

```bash
pnpm install
pnpm dev          # http://localhost:8080
pnpm typecheck    # vue-tsc --noEmit
pnpm test         # vitest run
pnpm lint         # eslint .
pnpm build        # 类型检查 + 生产构建
pnpm format       # prettier
pnpm server       # BFF :8787（在线音源，需 KuGouMusicApi :3000）
```

> 环境注意：
> - 要求 Node 20+，包管理器 pnpm。
> - 若终端没有 `pnpm`：`npm i -g pnpm`（需要权限），或临时用 `npx pnpm <cmd>`。
> - **TypeScript 固定在 5.9.x**：vue-tsc 3.x 不兼容 TS 7，升级前先验证 `pnpm typecheck`。
> - 8080 可能被本机其他服务（PHP/禅道）占用；Vite 默认绑 `localhost`。若冲突，用 `pnpm dev --port 8081`，不要修改默认端口。

## 目录

```
src/
├── core/player/        播放状态机、队列（与 Vue/DOM 无关，可单测）
├── core/source/        MusicSource 接口（types.ts）+ 注册表（registry.ts）
├── sources/            音源实现：local/（已占位）、http/（M7）
├── adapters/           浏览器差异：fs/（目录选择）、audio/、video/
├── services/           metadata、storage 等无 UI 服务
├── stores/             Pinia：player、library
├── components/         layout/（TopBar、PlayerBar）、common/
├── views/              Library、Collection、Settings
├── styles/             main.css（设计令牌 + 全局样式）
├── types/              跨模块类型
└── utils/              纯函数（format 等）
tests/unit/             Vitest
docs/                   需求、架构、任务卡、ADR
```

## 架构约束（违反会被打回）

1. `core/` **不得** import Vue、Pinia、DOM API；只放纯逻辑，必须可单测。
2. `sources/*` 只实现 `core/source/types.ts` 的 `MusicSource`，不直接操作 UI。
3. 浏览器差异（目录选择、音频、视频）全部放 `adapters/`；业务层不直接调 `window.showDirectoryPicker`。
4. `stores/` 只做 UI 状态聚合，不写解析/同步算法。
5. 新增音源：实现接口 + 在 `sources/index.ts` 注册，**不改播放器**。
6. 改接口必须同步改 `types.ts` 和 `docs/architecture.md`。

## 编码约定

- TypeScript `strict`，不用 `any`（确需时 `// eslint-disable-next-line` 并写原因）。
- 2 空格缩进；单引号；无分号（Prettier 配置）。
- 单文件 < 400 行；超了就拆 composable / 子组件。
- 组件名 PascalCase；组合式函数 `useXxx`；类型 PascalCase；常量 UPPER_SNAKE。
- 错误要可读（中文提示），不要 `console.log` 当业务逻辑。
- 注释只写"为什么"，不写"是什么"。

## 禁区

- ❌ 引入 UI 组件库（Element Plus、Ant Design 等）——会破坏工业风。
- ❌ 提交任何商业字体文件（Bender / Geometos / Gilroy）；`.gitignore` 已忽略 `src/assets/fonts/*`。
- ❌ 上传用户音频/视频到任何第三方。
- ❌ 为了让测试变绿而删除/跳过测试。
- ❌ 顺手重构与本任务无关的文件。
- ❌ 修改 `需求文档.md` 的已定稿决策（需先和用户确认）。

## 完成定义（DoD）

一个任务算完成，必须同时满足：

1. `pnpm typecheck` 通过
2. `pnpm test` 通过（新增逻辑要有测试）
3. `pnpm lint` 无 error/warning
4. `pnpm build` 通过
5. 相关文档/任务卡已更新（接口变更必须更新 `docs/architecture.md`）

## 工作流

1. 读任务卡：`docs/tasks/M*-*.md`，一次只做一个。
2. 先输出计划（要改哪些文件、为什么），再改代码。
3. 改完自己跑 DoD 四条命令。
4. 汇报：改了什么、怎么验证、有什么风险。
5. 不要跨任务"顺便"改别的文件。

## 文档索引

| 文档 | 用途 |
|---|---|
| `需求文档.md` | 需求与决策（唯一事实来源） |
| `docs/architecture.md` | 架构、模块边界、数据流 |
| `docs/tasks/` | 任务卡（一次一个） |
| `docs/adr/` | 技术决策记录 |
| `docs/论文规范.md` | 论文排版要求 |

## 提交约定

`feat|fix|refactor|docs|test|chore(scope): 描述`

示例：`feat(local-source): 支持递归扫描 WAV/MP3/FLAC`
