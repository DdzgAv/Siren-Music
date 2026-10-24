# 任务：解析元数据与封面

状态：已完成
里程碑：M2
完成摘要：已完成：`src/services/metadata.ts` 用 `parseBlob` 解析标签与封面，缺失时文件名/未知/占位兜底。
关联需求：FR-1.4、FR-1.5

## 背景

M2-01 只拿到文件名。本任务用 `music-metadata` 读取标签，填充标题/艺术家/专辑/时长/采样率/位深/码率，并提取内嵌封面。

## 目标

1. 用 `music-metadata` 的浏览器 API（`parseBlob`）解析每个音频文件。
2. 标签缺失时：标题用文件名（去扩展名），艺术家/专辑显示"未知"。
3. 内嵌封面转成 Blob URL；无封面用占位图。
4. 解析失败的单个文件不影响整体，记录错误但继续。
5. 1000 首解析不阻塞主线程、不爆内存。

## 改动范围

- 允许改：`src/sources/local/**`、`src/services/**`、`src/components/**`、`src/stores/library.ts`、`tests/**`
- 禁止改：`src/core/source/types.ts` 的字段（如需加字段先提出来）、`src/core/player/**`

## 实现提示

- 新增 `src/services/metadata.ts`：`parseTrackMetadata(file: File): Promise<Partial<Track>>`。
- 封面：`picture[0].data` → `Blob` → `URL.createObjectURL`，在曲目移除/重新扫描时 `revokeObjectURL`。
- 元数据解析放 Worker 或分批，每批 20–50 个。
- 单测：用构造的 `File` 或 mock `parseBlob`，覆盖"有标签/无标签/解析抛错"。

## 验收

- [ ] 四条 DoD 命令通过
- [ ] 一首带完整 ID3 的 MP3：标题/艺术家/专辑/时长/封面正确
- [ ] 一首无标签的 WAV：标题为文件名，艺术家/专辑为"未知"，显示占位图
- [ ] 1000 首扫描时页面仍可交互，内存无持续增长（DevTools Memory 观察）
- [ ] 损坏文件被跳过，列表仍完整

## 参考

- `docs/需求文档.md` §4.1
- `music-metadata` 浏览器用法（`parseBlob`）
