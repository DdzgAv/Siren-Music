# 任务：歌单与收藏

状态：已完成
里程碑：M4
完成摘要：`playlist` store（localStorage 持久化）+ 新建/删除歌单、添加/移除歌曲、♡ 收藏、播放全部；`TrackList` 组件复用本地管理与歌单列表；38 个单测。

## 背景

关联需求 FR-11。歌单与收藏是"我的音乐"页的核心，之前只有空壳。

## 目标

1. 新建 / 删除歌单，重名允许但空名拒绝。
2. 从曲库挑歌加入歌单，去重；可从歌单移除。
3. 播放条 ♡ 收藏当前歌曲；收藏页可取消收藏。
4. 歌单、收藏持久化到 localStorage。
5. 歌单/收藏列表支持"播放全部"。

## 改动范围

- `src/stores/playlist.ts`
- `src/components/library/TrackList.vue`
- `src/components/library/AddTracksDialog.vue`
- `src/views/LibraryView.vue`
- `src/components/layout/PlayerBar.vue`
- `tests/unit/playlist-store.spec.ts`

## 已知限制

- 曲库本身还没持久化，刷新后需要重新导入；歌单里存的是 track id，重新导入同名文件后会重新关联。
