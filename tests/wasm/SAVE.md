# M13-01 · 千首曲库内存、列表与封面保存

2026-12-30，main `c7d1247` 加未提交工作区。[前后对照](SAVE-DATA.md) · [优化后三类样本及故障注入](SAVE-PRODUCT.md) · [专项任务卡](../../docs/tasks/M13-01-rust-wasm.md)

## 结果

千首历史样本，四轮中位数。保存后增量指本次进程树物理占用相对进入本地管理前的变化。未强制 GC，不能解释为 JavaScript 堆大小或泄漏量。

|指标|默认 TypeScript 前 → 后|显式开启 Rust 前 → 后|
|---|---:|---:|
|刷新展示及保存后增量|646.02 → 357.86 MiB|746.48 → 172.29 MiB|
|峰值增量|733.18 → 557.21 MiB|752.27 → 208.81 MiB|
|点击导入至写事务完成|1973.40 → 1473.85 ms|690.90 → 358.45 ms|
|点击刷新至写事务完成|2113.75 → 1838.35 ms|735.80 → 329.55 ms|
|导入至首行可见|2199.90 → 2167.55 ms|1048.00 → 1001.25 ms|
|已有曲库重载至首行|517.30 → 461.50 ms|525.60 → 463.15 ms|
|滚动帧率|60 → 60 fps|60 → 60 fps|

上轮开启时展示和保存阶段最长 58 ms。本轮同一脚本重新测量，[改动前](save-before.jsonl)默认路径 5 次长任务，最长 61 ms，开启路径 6 次，最长 57 ms。其中每条路径各有 2 次发生在选目录至首行可见之间。[改动后](save-after.jsonl)两条路径共 16 次千首导入和刷新均未观察到 ≥50 ms 长任务。长任务以开始时刻归类，不能将每个长任务都归因于某个 Vue 函数或 JPEG 编码。

补充对照中，334 张不同封面的快照指纹前后一致，刷新无需重编码。默认 TS 保存后增量从 697.25 降至 596.69 MiB，峰值却从 778.67 升至 830.78 MiB。Rust 保存后增量从 555.02 降至 419.30 MiB，首次保存从 707.1 增至 735.5 ms。只做了单轮，不能推广为所有曲库的稳定收益。按本轮收尾范围，没有继续做额外的五次连续刷新。

## 改动和取舍

- 01 对超过 100 首的本地列表采用[视口渲染](../../src/composables/useTrackWindow.ts)。保留完整滚动高度、上下各 6 行缓冲，以及键盘焦点、指针捕获和移除动画中的行。1280 × 850 下首屏挂载 23 行。滚动探测经过中间、末尾第 1000 行并回到首行，小列表和其他列表维持原渲染方式。
- 07 在[封面保存](../../src/services/cover-cache.ts)按 MIME 与内容摘要复用结果，合并进行中的相同请求。LRU 双限额为 512 张和合计 16 Mi 个字符串字符，限制缓存本身，不限制页面总内存。大于 8 MiB 的原图不额外读取做摘要。无安全上下文、取流或摘要失败时仍可直接用 Image 解码。只处理本地 blob URL，保留已有 data URL，不向第三方发送文件。
- 维持 HTMLImageElement、白底居中裁切和 320 × 320 JPEG 质量 0.82。复用一个画布，每批最多两张图并行解码，解码后释放临时资源。每对曲目处理完检查 8 ms 时间片，超出即让出主线程。保留原 IndexedDB 结构、顺序写入与 TypeScript 降级。没有修改 Rust 默认开关或库快照格式。
- 历史批次的 334 个内嵌图实际只有一种内容，首次编码从 334 次降至 1 次，刷新为 0 次。不能据此推断完全不同封面也能只编码一次。补充对照使用同一千首目录和音轨，将原先带图的 334 首改为不同的合成 JPEG。每个开关单轮；不用于推断统计显著性。
- 保留 V-03。默认关闭时导入至首行仍超过 1.5 秒。无头浏览器和 OPFS 不覆盖真实磁盘权限或实际显示器。结果包含列表与封面两项共同影响。

## 方法和复测

环境和页面操作沿用[上轮](PRODUCT.md)，在同一台 M5、16 GiB 的 macOS 设备上用生产构建、独立 Chrome 无头配置与 OPFS。两版均按首行可见计时，额外核查实际落盘条数、来源 ID、顺序和完整滚动行程，不再要求千行同时挂载。每次导入及刷新各写入一次。刷新后等待列表展示和写事务结束，再等约 390 ms 采样。未将后续滚动或重载计入峰值。每轮都检查 320px 缩略图可解码，规范化随机目录前缀后对包括各缩略图 SHA-256 在内的曲目快照生成指纹。

本轮直接保留改动前的隔离副本实测。复测入口用当前源码的临时副本，替换为经核对与副本一致的 c7d1247 版本 TrackList.vue 和 cover-cache.ts，保留上轮 WASM 实现与扫描器。原工作区不切分支。脚本需在仓库根运行，使用不同文件名前缀避免覆盖归档。

```sh
node tests/wasm/save-before.mjs thousand > tests/wasm/new-save-before.jsonl
node tests/wasm/product.mjs all > tests/wasm/new-save-after.jsonl
node tests/wasm/product.mjs fallback > tests/wasm/new-save-after-fallback.jsonl
node tests/wasm/product.mjs faults > tests/wasm/new-save-after-faults.jsonl
node tests/wasm/save-before.mjs distinct > tests/wasm/new-distinct-before.jsonl
node tests/wasm/product.mjs distinct > tests/wasm/new-distinct-after.jsonl
node tests/wasm/product-report.mjs new-save-after
node tests/wasm/save-report.mjs new-
```

补充原始记录：[不同封面前](distinct-before.jsonl)、[不同封面后](distinct-after.jsonl)、[自动回退](save-after-fallback.jsonl)、[异常与超时](save-after-faults.jsonl)。
