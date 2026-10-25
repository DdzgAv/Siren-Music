# 任务：本地歌曲右拉删除

状态：已完成
里程碑：M9
完成摘要：本地管理列表用 Pointer Events 实现右拉手势，超过 80px 松手后滑出 + 淡出 + 高度收起，再从曲库移除并持久化；69 个单测。

## 行为

- 仅本地管理列表启用（歌单/收藏仍是「移出列表」按钮）
- 右拉时左侧露出红色「删除」区，超过阈值提示「松开删除」
- 松手未过阈值自动回弹，且不会触发播放
- 删除只移除应用内曲库记录，不删除磁盘文件

## 改动

- `components/library/TrackList.vue`：`swipeDelete` prop、Pointer 拖拽、删除动画
- `stores/library.ts`：`removeTrack(id)`
- `views/LibraryView.vue`：删除后持久化快照
