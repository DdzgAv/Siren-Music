# 任务：本地歌曲右拉删除

状态：已完成
里程碑：M9
完成摘要：本地管理、歌单、收藏统一用 Pointer Events 实现**左拉**手势；拖过行宽一半松手后向左滑出 + 淡出 + 高度收起；没有红色提示块；69 个单测。

## 行为

- 本地管理、歌单、收藏都启用
- 向左拖动，超过行宽 50% 松手删除；没有红色背景/提示
- 拖动时行会轻微变淡，松手未过阈值自动回弹，且不会触发播放
- 删除语义：本地管理移除曲库记录；歌单移出歌单；收藏取消收藏
- 本地管理只移除应用内记录，不删除磁盘文件

## 改动

- `components/library/TrackList.vue`：`swipeDelete` prop、Pointer 拖拽、删除动画
- `stores/library.ts`：`removeTrack(id)`
- `views/LibraryView.vue`：删除后持久化快照
