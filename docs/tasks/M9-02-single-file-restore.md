# 任务：单文件导入持久化与统一导入入口

状态：已完成
里程碑：M9
完成摘要：`showOpenFilePicker` 保存单文件句柄（IndexedDB），刷新后可重新授权；「选择文件 / 导入文件夹」合并为一个「导入」下拉菜单；69 个单测。

## 背景

用户用「选择文件」导入单个 FLAC，刷新后只有元数据、没有目录句柄，恢复访问时报“没有可恢复的文件夹”。

## 改动

- `adapters/fs`：新增 `pickAudioFileHandles()`，Chrome 走 `showOpenFilePicker`，其他浏览器回退 `<input>`
- `sources/local/standalone.ts`：单文件句柄注册表
- `sources/local/restore.ts`：`restoreStandaloneHandles()` 逐个授权并放回文件索引
- `services/library-db.ts`：快照新增 `files`
- `LibraryView`：导入变为一个按钮 + 菜单（文件夹 / 文件）
- 旧快照没有句柄时提示“请重新导入一次”

## 已知限制

- 非 Chrome/Edge 仍走 input，无法持久化句柄
- 多个单文件恢复时，浏览器可能对每个文件弹一次授权
