# 任务：视频时间轴同步

状态：待开始
里程碑：M6
关联需求：FR-8.1 ~ FR-8.7

## 背景

原型最有辨识度的功能：把视频片段"钉"到歌曲时间段，播到该段自动全屏播放视频并保持音画同步。本任务在 Web 端复刻（B 方案）。

## 目标

1. 导入本地视频（mp4/webm 保证；MKV 尽力，失败给可读提示）。
2. 每首歌可绑定一个视频 + 多个时间段 `{ start, end, videoStart }`。
3. 音频为主时钟：`video.currentTime = videoStart + (audio.currentTime - start)`。
4. 误差 > 150ms 才硬校正；暂停/拖动/切歌同步。
5. 进入/离开时间段时显示/隐藏视频层，视频静音。
6. 绑定关系持久化（歌曲 ID + 文件名 + 时间段），刷新后一键恢复。

## 改动范围

- 允许新增：`src/adapters/video/**`、`src/core/player/video-sync.ts`、`src/components/player/VideoLayer.vue`、`src/stores/video.ts`
- 允许改：`src/views/LibraryView.vue`（入口）、`src/components/layout/PlayerBar.vue`（开关）
- 禁止改：`src/core/source/types.ts`、扫描/播放核心逻辑

## 实现提示

- 同步逻辑写成纯函数 `resolveVideoTime(segments, audioTime)`，单测覆盖边界（段首、段尾、跨段、无匹配）。
- 播放中用 `rAF`，不要 `setInterval`；后台标签页会被节流，`visibilitychange` 时暂停并重新对齐。
- 视频文件不进 IndexedDB；只存文件名/句柄，恢复时请求授权。
- 编码预检：`video.canPlayType('video/mp4; codecs="avc1.42E01E"')`。

## 验收

- [ ] 四条 DoD 命令通过
- [ ] 绑定 2 个时间段，播放到起点 200ms 内出现视频，到终点隐藏
- [ ] 拖动进度到段中，视频 1 秒内对齐（误差 < 150ms）
- [ ] 切后台 10 秒回来，音画仍同步
- [ ] 导入 MKV 不支持时给出"建议转 MP4"提示，不崩溃
- [ ] `resolveVideoTime` 有边界单测

## 参考

- `docs/需求文档.md` §4.8、§5.5
