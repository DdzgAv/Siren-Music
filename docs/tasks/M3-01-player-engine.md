# 任务：播放器内核（AudioEngine + 状态机 + 队列）

状态：已完成
里程碑：M3
完成摘要：`AudioEngine` + 状态机 + 队列/四种模式 + 进度/seek/音量 + 队列抽屉 + 快捷键；27 个单测覆盖状态机与队列算法。
关联需求：FR-3.1 ~ FR-3.9、FR-4.1 ~ FR-4.3

## 背景

现在底部播放条只是占位，点播放只切换图标。本任务实现真正的播放能力，并把状态机与 UI 解耦，保证可单测。

## 目标

1. `adapters/audio`：封装 `<audio>`，提供 `load / play / pause / seek / setVolume / destroy` 与事件订阅。
2. `core/player`：状态机 `idle → loading → playing → paused → ended / error`，规则见需求 §5.4。
3. 队列：播放全部、下一首播放、上/下一首、删除、清空；四种模式（顺序/列表循环/单曲/随机）。
4. 进度：`timeupdate` + `rAF` 更新，拖动 seek 时暂停更新。
5. 失败处理：`error` 或 10s 超时自动下一首，连续 3 次失败暂停并提示。
6. 快捷键：空格、←→、↑↓（输入框聚焦时不触发）。

## 改动范围

- 允许新增/修改：`src/adapters/audio/**`、`src/core/player/**`、`src/stores/player.ts`、`src/components/layout/PlayerBar.vue`、`tests/**`
- 禁止改：`src/core/source/types.ts`（音源接口）、`src/views/LibraryView.vue` 的扫描逻辑

## 实现提示

- `AudioEngine` 不 import Vue；用回调/事件（`on('ended', cb)`）与外界通信。
- 状态机写成纯函数或类：`transition(state, event)`，单测覆盖非法迁移。
- 随机模式：Fisher–Yates + 当前曲置顶，维护 `queue` 与 `shuffledQueue` 双索引。
- Blob URL 在切歌时 `revoke`，避免内存泄漏。
- 播放模式持久化到 localStorage（只存模式，不存音频）。

## 验收

- [ ] 四条 DoD 命令通过
- [ ] 播放/暂停/切歌无爆音；拖动进度条后从目标位置继续
- [ ] 四种模式行为正确（顺序播完暂停、列表循环回到开头、单曲循环、随机不重复）
- [ ] 删除一首正在播放的歌，自动播下一首且不崩
- [ ] 连续 3 首失败后暂停并提示
- [ ] 状态机、随机算法、时间格式化有单测

## 参考

- `docs/需求文档.md` §4.3、§4.4、§5.4
- `src/views/LibraryView.vue`（播放入口后续接这里）
