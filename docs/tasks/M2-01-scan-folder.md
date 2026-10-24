# 任务：选择文件夹并递归扫描音频

状态：已完成
里程碑：M2
完成摘要：已完成：`src/sources/local/scanner.ts` 递归扫描 + 并发解析，`LibraryView` 展示列表；单测使用合成 WAV 验证。
关联需求：FR-1.1、FR-1.2、FR-1.3、FR-1.6、FR-1.9

## 背景

M1 只有空壳：点"选择音乐文件夹"只弹提示。本任务要打通"选目录 → 扫描 → 得到曲目列表"的最小闭环，为 M2-02（元数据）和 M3（播放）提供数据。

## 目标

1. 用户选择目录后，递归扫描子目录（可在设置关闭）。
2. 只收集 `.wav` / `.mp3` / `.flac`（大小写不敏感），其它文件静默忽略。
3. 产出 `Track[]`（先只填 `id/sourceId/nativeId/title/format/fileSize`，标题暂用文件名）。
4. 扫描过程有进度（已扫描数 / 总数或当前路径），主线程不卡顿。
5. 曲库页从空状态切换为列表（可先简表，虚拟列表留给后续）。

## 改动范围

- 允许改：`src/sources/local/**`、`src/adapters/fs/**`、`src/stores/library.ts`、`src/views/LibraryView.vue`、`tests/**`
- 允许新增：`src/sources/local/scanner.ts`、`src/workers/scan.worker.ts`（如需）
- 禁止改：`src/core/player/**`、`src/core/source/types.ts` 的接口签名、`docs/需求文档.md`

## 实现提示

- 目录句柄：`PickedDirectoryHandle.values()` 异步迭代；文件用 `getFile()`。
- 大目录用 `requestIdleCallback` 或 Web Worker 分批，每批 `await` 让出主线程。
- `Track.id` 用 `${sourceId}:${relativePath}`，`nativeId` 存相对路径。
- 扫描结果先放内存 + `libraryStore.setTracks()`；IndexedDB 持久化可留给下一任务。

## 验收

- [ ] `pnpm typecheck && pnpm test && pnpm lint && pnpm build` 全过
- [ ] 选一个含 100+ 音频的目录，10 秒内出列表，滚动/点击不卡
- [ ] 目录里有图片、`.txt`、`.ds_store` 时不报错、不出现在列表
- [ ] 取消选择（Esc）不报错、不弹提示
- [ ] 刷新页面后提示"重新授权"，符合浏览器限制
- [ ] 为 `scan` 的纯函数（扩展名过滤、路径拼接）补单测

## 参考

- `src/core/source/types.ts`
- `src/adapters/fs/index.ts`
- `docs/需求文档.md` §4.1
