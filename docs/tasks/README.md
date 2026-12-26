# 任务卡使用说明

## 怎么用

1. 打开一张任务卡（`docs/tasks/M*-*.md`），一次只做一张。
2. 把任务卡路径丢给 Codex：
   ```
   读 AGENTS.md 和 docs/需求文档.md 的相关章节，然后实现 docs/tasks/M2-01-scan-folder.md。
   先输出计划，再改代码；完成后跑 pnpm typecheck && pnpm test && pnpm lint && pnpm build。
   ```
3. 改完自己看 `git diff`，确认没有越界改动。
4. 任务卡完成后，在文件顶部把 `状态` 改为 `已完成`，并补一行实际改动摘要。

## 写任务卡的模板

```md
# 任务：<一句话>

状态：待开始 | 进行中 | 已完成
里程碑：M2

## 背景
（为什么要做，关联需求编号 FR-x.x）

## 目标
（可验证的结果，不写实现细节）

## 改动范围
- 允许改：src/xxx、tests/xxx
- 禁止改：core/player、docs/需求文档.md

## 验收
- [ ] pnpm typecheck / test / lint / build 通过
- [ ] 手动验证步骤 1/2/3
- [ ] 新增逻辑有单测

## 参考
（相关文件、接口、原型截图）
```

## 任务列表

| 任务 | 里程碑 | 状态 |
|---|---|---|
| [M2-01 选择文件夹并扫描](M2-01-scan-folder.md) | M2 | 已完成 |
| [M2-02 元数据与封面](M2-02-metadata.md) | M2 | 已完成 |
| [M3-01 播放器内核](M3-01-player-engine.md) | M3 | 已完成 |
| [M4-01 歌单与收藏](M4-01-playlists.md) | M4 | 已完成 |
| [M5-01 歌词](M5-01-lyrics.md) | M5 | 已完成 |
| [M6-01 视频时间轴同步](M6-01-video-sync.md) | M6 | 已完成 |
| [M7-01 在线音源 BFF](M7-01-http-source.md) | M7 | 已完成 |
| [M8-01 曲库持久化](M8-01-persistence.md) | M8 | 已完成 |
| [M8-02 队列与进度持久化](M8-02-player-persistence.md) | M8 | 已完成 |
| [M8-03 曲库、播放与网关回归](M8-03-playback-regression.md) | M8 | 实现完成，真实上游待验收 |
| [M9-01 播放条/歌词页/视频弹窗改版](M9-01-player-ui.md) | M9 | 已完成 |
| [M9-02 单文件导入持久化](M9-02-single-file-restore.md) | M9 | 已完成 |
| [M9-03 歌曲左拉删除](M9-03-swipe-delete.md) | M9 | 已完成 |
| [M9-04 封面持久化](M9-04-cover-persistence.md) | M9 | 已完成 |
| [M10-01 原版动效与本地管理](M10-01-motion.md) | M10 | 已完成 |
| [M10-02 登录错误与首页空白](M10-02-home-login-fix.md) | M10 | 已完成 |
| [M10-03 播放页操作精简](M10-03-now-playing-actions.md) | M10 | 已完成 |
| [M11-01 首页重构与拖拽歌单](M11-01-home-refactor.md) | M11 | 已完成 |
| [M11-02 手机式合并与纯白歌单卡](M11-02-folder-merge.md) | M11 | 已完成 |
| [M12-01 K 歌会话与本地录音](M12-01-karaoke-session.md) | M12 | 实现完成，真实设备待验收 |
| [M12-02 本机伴奏分离与录后混音](M12-02-demucs-remix.md) | M12 | 已实现，实唱待验收 |
