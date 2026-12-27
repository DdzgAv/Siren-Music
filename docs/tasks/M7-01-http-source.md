# 任务：在线音源（BFF + Provider + HttpSource）

状态：已完成
里程碑：M7
完成摘要：`server/index.mjs` BFF（health/search/url/lyric/QR 登录/登出，cookie 持久化）+ `sources/http` + 搜索结果页 + 扫码登录弹窗；取流默认 128k（320 自动回退），设备 cookie 不参与取流签名；在线歌词走酷狗两步接口；新增歌手搜索（圆圈选择）与歌曲分页；52 个单测。
关联需求：FR-10.1 ~ FR-10.5、§6

2026-12-27 回归：保留搜索框输入大小写。仅歌词候选和下载接口接受 status 与 errcode 同为 200 的响应，仍检查候选与正文。搜索和歌手列表兼容备用封面字段。

2026-12-26 回归：取流响应中识别 20028，立即返回 401。无地址且提示购买或套餐时单独提示曲目权益。已用模拟上游验证，两首实际匹配的伴奏仍无播放地址。

FastAPI 迁移后，默认网关入口改为 `server/bff/`，继续使用既有 `/api` 接口与会话格式。运行 `pnpm test:server` 验证搜索、取流回退、歌词缓存、扫码会话、登出与失败响应。下文保留 M7 原任务的设计背景。

## 背景

本地曲库完成后，接入在线音源。默认酷狗（`MakcRe/KuGouMusicApi`），落雪（LX）只留 Provider 接口。注意：实测取播放地址会被风控（`20028`），必须做登录与降级。

## 目标

1. `server/`：Node BFF，提供 `/api/health`、`/api/search`、`/api/track/:id/url`、`/api/login/qr`。
2. BFF 内 `Provider` 抽象：`kuGou`（默认）、`lx`（空实现，抛未实现）。
3. 前端 `sources/http`：实现 `MusicSource`，只调 `/api`。
4. 登录：二维码流程，cookie 只存在 BFF，不下发前端。
5. 失败降级：取流失败跳过并提示，连续失败不阻塞队列；在线源可一键关闭。

## 改动范围

- 新增：`server/**`、`src/sources/http/**`、`src/services/api.ts`
- 允许改：`src/sources/index.ts`、`src/stores/library.ts`、`src/views/LibraryView.vue`
- 禁止改：`src/core/player/**`、`src/core/source/types.ts` 的接口签名

## 实现提示

- BFF 用 Fastify/Express 均可；加 `@fastify/cors` 或手写 CORS，仅允许本地/部署域名。
- `Provider` 接口：`search(q)`、`getUrl(id, quality)`、`getLyric(id)`；返回统一 `Track`。
- 酷狗 provider 包 `KuGouMusicApi`（默认 3000），BFF 负责注入 cookie、重试、错误归一。
- 登录态存 BFF 内存/加密文件；前端只拿 `loggedIn: boolean`。
- 开发时 Vite `server.proxy` 把 `/api` 指到 BFF。

## 验收

- [ ] 四条 DoD 命令通过（BFF 单独 `pnpm --dir server test`）
- [ ] `/api/search?q=周杰伦` 返回统一 `Track[]`，前端能展示在线结果并标注来源
- [ ] 未登录时取流失败自动跳过，本地播放不受影响
- [ ] 二维码登录成功后能取到播放地址（若风控仍拦，记录错误并降级）
- [ ] 前端 Network 中看不到原始 cookie
- [ ] `lx` provider 调用时返回"未实现"，不影响默认流程

## 2026-12-28 总控汇总

FastAPI 工作区已补齐参数错误提示与 BUG-017 取流回退，保留原契约。模拟回归已通过，运行实例及真实账号仍待 V-02。详见[后端进度](../后端开发进度.md)和[接口契约](../API接口契约.md)。

## 参考

- `docs/需求文档.md` §6（含实测记录与 Provider 设计）
- `MakcRe/KuGouMusicApi` 文档
