# 任务：曲库持久化与访问恢复

状态：已完成
里程碑：M8
完成摘要：`services/library-db.ts`（IndexedDB 快照）+ `sources/local/restore.ts`（权限申请与文件索引重建）；刷新后恢复曲目，点「恢复访问」重新授权即可播放；62 个单测。

## 背景

之前刷新页面曲库和文件句柄全部丢失，歌单/收藏虽然持久化但无法关联。关联需求 FR-1.7、FR-1.8。

## 目标

1. 导入后把曲目元数据 + 根目录句柄写入 IndexedDB。
2. 刷新后立即恢复曲目列表，显示"需要重新授权"提示。
3. 用户点「恢复访问」触发浏览器权限弹窗，授权后重建路径→句柄索引。
4. 恢复后本地播放、歌词、视频绑定都能继续用。

## 改动范围

- `src/services/library-db.ts`
- `src/sources/local/roots.ts`
- `src/sources/local/restore.ts`
- `src/sources/local/scanner.ts`
- `src/stores/library.ts`
- `src/views/LibraryView.vue`
- `src/App.vue`
- `tests/unit/restore.spec.ts`

## 已知限制

- 封面是 Blob URL，刷新后失效（显示占位），需要后续存缩略图。
- 浏览器要求用户手势才能重新授权，无法自动恢复。
- 队列和播放进度还没持久化。
