# AGENTS.md

> 给 AI 编码代理（Codex 等）的项目说明书。**开始任何改动前，先读完本文件和 `需求文档.md` 的相关章节。**

## 跨会话交接（自动执行，无需用户提醒）

### 开始工作前

1. 在本仓库开启新会话、接手其他会话的任务或上下文压缩后恢复时，先读完本文件，再依次读取根目录的 [开发进度](开发进度.md)、[已知问题](已知问题.md)、[技术决策](技术决策.md)。再读 [项目计划](项目计划.md) 确认阶段、分工与接手入口。不要假设能看到其他会话的聊天记录。
2. 执行 `git status --short --branch` 和 `git log -3 --oneline`，核对分支、提交和已有改动。进度与实际不符时检查相关 diff 和测试，保留他人改动。缺失信息标为待确认。
3. 根据本次目标读取 [需求文档](需求文档.md) 相关章节和对应任务卡。启动看 README，接口和架构看 docs/architecture.md 与相关 ADR。旧《项目交接说明》仅供追溯。需求以定稿文档为准，实现以当前分支和工作区为准。
4. 开发前简述接手状态、范围和验证计划。进度中的建议不等于授权，按用户本次指定的任务执行。

### 自动检查点（所有角色，无需用户发送交接指令）

- 按“下一步前额度就可能耗尽”安排交接。收到开发任务或用户变更目标后，完成必要的只读核对即先写入目标、约束、验收条件与下一步，再开始实现。每个独立步骤开始前留下意图与预期结果，完成后立即更新事实和下一步，不依赖终止时收到通知或还有一次回复机会。
- 用户只说“继续”或“额度用完了，接着做”时，按角色查找最近未完任务。即使旧条目写着已完成也核对更晚的代码变化。先判断哪些步骤已实际完成、哪些结果未知，再从首个未完成步骤继续。不要求旧会话补交接，也不把待办建议当成已授权任务。

- 新会话、接手、上下文压缩后自动运行只读的 `node scripts/resume.mjs`，已知角色可追加编号（如 `02`）。按[恢复流程](docs/多会话协作规范.md#自动检查点)核对本角色原文及 Git 差异。脚本不可用时直接读取相同记录。只说“继续前端/后端/Rust”即按对应角色恢复未完任务，无需粘贴旧对话。
- 第一次改动前、每个可独立恢复的功能或修复完成后、关键验证结束时、长耗时操作前后、阻塞或切换任务时，立即将当前状态写入本角色记录顶部。长任务持续编辑期间每约 15 分钟在安全步骤边界补记有变化的内容。不要等关闭会话、额度耗尽或用户提醒。
- 同一任务更新当前检查点，保留完成证据和历史条目。最后一次回复前写明完成或暂停、未验证项及下一步。只读咨询或用户禁止写入时不落盘。检查点不触发自动 Git 提交、推送或服务操作。

### 多会话分工与收尾

- 在上述第 1 步之后，读 [多会话协作规范](docs/多会话协作规范.md)、[前端进度](docs/前端开发进度.md) 和 [后端进度](docs/后端开发进度.md) 的最新条目。涉及在线接口、视频和本机分离时读 [API 接口契约](docs/API接口契约.md)。先确认角色、文件范围与重叠改动，再动手。
- 用户指定「00-毕设总控与开发进度」为总控。仅总控维护根目录三份交接文档、共享配置、脚本、架构和接口契约。总控接手时核对两端未汇总记录，开发收尾同步全局进度、问题、决策及相关任务卡。
- 01 前端负责 src/ 和 tests/unit/，只写前端进度。02 后端负责 server/，只写后端进度。03 至 07 按协作规范写各自记录。07-Rust 性能优化先读 [M13-01](docs/tasks/M13-01-rust-wasm.md)，实验阶段只写 rust/、tests/wasm/ 和该任务卡。这里的“只写”针对交接文档，专属任务卡仍由负责人维护。
- 开始、暂停和完成开发时更新本角色记录，写明范围、基线、实际验证、未完成项及需总控协调的事项。写前重读并保留其他会话内容。只读咨询或禁止写入时不改文件。
- 各端不得自行改动共享 Git 暂存区或启停其他服务。共享环境未经用户要求不运行 `pnpm stop:all`。改动服务脚本须用 `node --test scripts/services.test.mjs` 隔离回归。不自动提交、推送。不得记录凭据、个人文件路径或原始聊天记录。

## 项目是什么

`web-music-player`：基于 Web 的多音源音乐播放器（毕业设计）。

- 技术栈：Vue 3 + TypeScript + Vite + Pinia
- 形态：浏览器前端 `8080`，本地播放可独立运行。在线请求经 FastAPI `8787` 对接独立的 KuGouMusicApi `3000`
- 音源：本地文件夹（P0）+ 在线源（P1，经 BFF）
- 视觉：纯白底 + 明日方舟工业风（方括号、刻线、黑色大字）
- 当前阶段：见 [开发进度](开发进度.md)，不在此重复维护里程碑

## 命令

```bash
pnpm install
pnpm dev          # http://localhost:8080
pnpm typecheck    # vue-tsc --noEmit
pnpm test         # vitest run
pnpm test:server  # uv + pytest，FastAPI 网关回归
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
├── sources/            音源实现：local/、http/
├── adapters/           浏览器差异：fs/（目录选择）、audio/、video/
├── services/           metadata、storage 等无 UI 服务
├── stores/             Pinia：player、library
├── components/         layout/（TopBar、PlayerBar）、common/
├── views/              Library、Collection、Settings
├── styles/             main.css（设计令牌 + 全局样式）
├── types/              跨模块类型
└── utils/              纯函数（format 等）
server/bff/             FastAPI 网关（Python 3.12+，uv）
server/tests/           pytest
tests/unit/             Vitest
docs/                   需求、架构、任务卡、ADR
```

## 架构约束（违反会被打回）

1. `core/` **不得** import Vue、Pinia、DOM API；只放纯逻辑，必须可单测。
2. `sources/*` 只实现 `core/source/types.ts` 的 `MusicSource`，不直接操作 UI。
3. 浏览器差异（目录选择、音频、视频）全部放 `adapters/`；业务层不直接调 `window.showDirectoryPicker`。
4. `stores/` 只做 UI 状态聚合，不写解析/同步算法。
5. 新增音源：实现接口 + 在 `sources/index.ts` 注册，**不改播放器**。
6. 改接口须按契约流程协调，前端同步相关 `types.ts`，总控同步 `docs/architecture.md` 和接口契约。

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

总控集成验收执行以下全部适用检查。并行开发时前端负责 1–4，后端负责 5，各角色都执行 6。单端完成后由总控补齐集成验收。

1. `pnpm typecheck` 通过
2. `pnpm test` 通过（新增逻辑要有测试）
3. `pnpm lint` 无 error/warning
4. `pnpm build` 通过
5. 涉及网关或在线接口时，`pnpm test:server` 通过
6. 已按角色更新对应进度与任务卡，共享事项已交给总控或完成汇总

## 工作流

1. 读任务卡：`docs/tasks/M*-*.md`，一次只做一个。
2. 先输出计划（要改哪些文件、为什么），再改代码。
3. 改完自己执行适用的 DoD 检查，完成交接更新。
4. 汇报：改了什么、怎么验证、有什么风险。
5. 不要跨任务"顺便"改别的文件。

## 文档索引

| 文档 | 用途 |
|---|---|
| `项目计划.md` | 阶段目标、任务优先级与交接模板，阶段或分工变化时由 00 更新 |
| `开发进度.md` | 当前状态、验证结果和下一步 |
| `已知问题.md` | 缺陷、待验收项与回归依据 |
| `技术决策.md` | 技术取舍及需求、ADR 索引 |
| `需求文档.md` | 需求与决策（唯一事实来源） |
| `docs/architecture.md` | 架构、模块边界、数据流 |
| `docs/tasks/` | 任务卡（一次一个） |
| `docs/adr/` | 技术决策记录 |
| `docs/论文规范.md` | 论文排版要求 |

## 提交约定

`feat|fix|refactor|docs|test|chore(scope): 描述`

示例：`feat(local-source): 支持递归扫描 WAV/MP3/FLAC`
