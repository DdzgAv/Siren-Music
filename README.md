# Hydrogen Web · 多音源音乐播放器

基于 Web 的音乐播放器，毕业设计项目。本地文件夹为主音源，在线音源通过自建网关接入，支持视频时间轴同步。

**当前状态：M9 UI**（播放条/歌词页对齐原型、播放页沉浸路由、本地歌曲右拉删除；曲库/队列/进度可恢复；在线源已通）。

## 快速开始

```bash
pnpm install
pnpm dev        # http://localhost:8080
```

> 没有 pnpm？`npm i -g pnpm`，或临时 `npx pnpm install`。
> 8080 被占用时：`pnpm dev --port 8081`。

## 脚本

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 开发服务器（8080） |
| `pnpm build` | 类型检查 + 生产构建 |
| `pnpm preview` | 预览构建产物 |
| `pnpm typecheck` | vue-tsc |
| `pnpm test` | Vitest 单测 |
| `pnpm lint` | ESLint |
| `pnpm format` | Prettier |
| `pnpm server` | 启动 BFF（:8787，在线音源用） |

## 在线音源（可选）

在线搜索需要两个本地服务：

```bash
# 1) 酷狗 API（单独 clone https://github.com/MakcRe/KuGouMusicApi，默认 3000 端口）
cd KuGouMusicApi && npm run dev

# 2) BFF（本项目，8787）
pnpm server

# 3) 前端
pnpm dev
```

- 顶部 SEARCH 输入关键词回车 → 在线结果页（歌手圆圈 + 歌曲分页）
- 未登录只能搜索；播放需要点「登录酷狗」扫码（酷狗风控）
- 取流默认 128k（320k/无损需要 VIP，会自动回退）
- 登录态持久化在 `server/.session.json`（已 gitignore），重启 BFF 不用重扫
- 在线歌曲的歌词由 BFF 代理酷狗歌词接口，自动加载
- 搜索返回歌手列表，点圆圈选中歌手并加载其歌曲；歌曲支持「加载更多」
- 登录态只保存在 BFF 内存，刷新页面/重启 BFF 会失效
- 不想启用在线源：`VITE_ENABLE_ONLINE=false pnpm dev`

## 目录

```
src/
├── core/        播放器与音源抽象（与框架无关）
├── sources/     音源实现（local / http）
├── adapters/    浏览器能力封装（fs / audio / video）
├── services/    元数据、存储等
├── stores/      Pinia
├── components/  布局与通用组件
├── views/       页面
├── styles/      设计令牌与全局样式
└── utils/       纯函数
tests/unit/      Vitest
docs/            需求、架构、任务卡
```

## 环境要求

- Node 20+
- pnpm
- Chrome / Edge（Safari、Firefox 不支持目录句柄）
- TypeScript 固定 5.9.x（vue-tsc 暂不兼容 TS 7）

## 文档

- [需求文档](需求文档.md)
- [架构说明](docs/architecture.md)
- [任务卡](docs/tasks/README.md)
- [论文规范](docs/论文规范.md)
- [AGENTS.md](AGENTS.md)（给 Codex 的说明书）

## 状态

| 里程碑 | 内容 | 状态 |
|---|---|---|
| M1 | 骨架：路由、布局、空状态、音源接口、测试 | ✅ |
| M2 | 本地曲库：选目录、扫描、元数据、列表 | ✅ |
| M3 | 播放器：状态机、队列、进度 | ✅ |
| M5 | 歌词 | ✅ |
| M6 | 视频时间轴同步 | ✅ |
| M7 | 在线音源（BFF） | ✅ |
| M8 | 测试与部署 | ⬜ |
