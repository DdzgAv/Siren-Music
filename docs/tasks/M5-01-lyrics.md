# 任务：歌词

状态：已完成
里程碑：M5
完成摘要：LRC 解析器（多时间标签/offset/毫秒）+ 同名 `.lrc` 自动索引 + 全屏歌词页（当前行黑底高亮、自动滚动、点击跳转、导入 LRC）；49 个单测。

## 背景

关联需求 FR-6。原型最有辨识度的界面就是全屏滚动歌词。

## 目标

重启恢复为暂停时，打开歌曲详情可加载当前曲目的歌词，无需先播放。酷狗歌词成功码见 M7-01。

1. 解析 LRC：`[mm:ss.xx]`、一行多个时间标签、`[offset:±ms]`。
2. 扫描目录时索引同名 `.lrc`，播放时自动加载。
3. 全屏歌词页：当前行黑底白字、自动居中滚动、其他行灰色。
4. 拖动进度时关闭平滑滚动，避免"瀑布"。
5. 支持手动导入 `.lrc`；没有歌词时显示空状态。
6. 点击歌词行跳转到对应时间。

## 改动范围

- `src/core/lyrics/parse.ts`
- `src/stores/player.ts`（lyrics 状态、加载、导入、seeking）
- `src/sources/local/scanner.ts`（索引 `.lrc`）
- `src/components/player/LyricsView.vue`
- `src/components/layout/PlayerBar.vue`（词按钮）
- `tests/unit/lyrics.spec.ts`、`tests/unit/player-lyrics.spec.ts`

## 已知限制

- 只读同名 `.lrc`，不做内嵌歌词与翻译（按需求确认）。
- 「选择文件」导入的单曲没有同目录上下文，需要手动导入 LRC。
