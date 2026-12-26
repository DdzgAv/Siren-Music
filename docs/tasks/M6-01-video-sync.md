# 任务：视频时间轴同步

状态：已完成
里程碑：M6
完成摘要：`core/player/video.ts`（片段映射 + 150ms 漂移阈值）+ `stores/video.ts`（绑定/片段/持久化）+ `VideoLayer`（音频主时钟 rAF 同步、后台暂停）+ `VideoDialog`（选视频、设起点/时长、多片段）；58 个单测。

## 背景

关联需求 FR-8。原型最有辨识度的功能：把视频片段绑定到歌曲时间段。

## 目标

2026-12-27 回归（BUG-020）

- 视频确认后定位到插入点，0 从歌首开始。播放段 0 使用完整视频，歌曲先结束则截断。同起点再次添加会更新该段。重叠时取已开始且起点最晚的有效片段。
- 点击画面切换播放与暂停。点左上详情卡或 Esc 退出视频，保留绑定与音乐状态。详情卡只放退出入口和歌曲进度，拖动时按片段偏移定位，松开到片段外隐藏视频。
- 组件验证见 `video-controls.spec.ts`，时间映射见 `video-sync.spec.ts`。

1. 每首歌绑定一个本地视频，可设多个 `{ start, end, videoStart }` 片段。
2. 播到片段内全屏播放视频，音频为主时钟，误差 > 150ms 才校正。
3. 暂停/拖动/切歌同步；后台标签页暂停视频。
4. 视频静音，只出音频；片段持久化到 localStorage。
5. 视频文件本身不持久化，刷新后需要重新选择（浏览器安全模型）。

## 改动范围

- `src/core/player/video.ts`
- `src/stores/video.ts`
- `src/components/player/VideoLayer.vue`
- `src/components/player/VideoDialog.vue`
- `src/components/layout/PlayerBar.vue`（视频按钮）
- `src/App.vue`
- `tests/unit/video-sync.spec.ts`

## 已知限制

- 视频文件不能持久化，刷新后需要重新选择（绑定关系保留）。
- MKV 仅尽力而为，导入前没有做编码预检。
- 没有做视频导出/合成。
