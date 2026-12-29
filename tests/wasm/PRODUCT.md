# M13-01 · 产品接入试验与当前开关

2026-12-29，main `c7d1247` 加工作区改动。[实测明细](PRODUCT-DATA.md) · [对照原始数据](product.jsonl) · [故障回退记录](product-fallback.jsonl) · [任务卡](../../docs/tasks/M13-01-rust-wasm.md)

## 2026-12-29 试验结论（历史）

当时保留默认关闭。1000 首四轮导入到首行可见中位数 2166.75 → 1057.50 ms，重载到首行 521.15 → 514.05 ms。开关两组均约 60 fps。开启后扫描阶段未观察到 ≥50 ms 长任务，扫描后展示与保存阶段仍有 4 次，最长 58 ms。1000 首浏览器峰值增量 736.90 → 754.60 MiB，刷新展示和保存后的增量也从 646.02 增至 748.34 MiB，不据此推断泄漏。混合和大封面批次的峰值增量则分别减少 35.30 和 112.44 MiB。页面数字包含播放器、Vue、缩略图和数据库，与独立解析测试不可直接比较。

24 次独立对照均验证导入、刷新、重载。开启时 12 个批次的导入及刷新共 8224 首次均收到 WASM 成功结果，四路 Worker 均已关闭，正常样本没有降级。关闭时无 WASM 请求。每次扫描只保存一次快照。刷新和重载后 ID、顺序及封面一致。每轮短样本仅 167 首 WAV 中文标题与原版不同，Rust 读出生成时写入的「合成测试2」，保留此差异供确认。两类完整时长批次字段一致，VBR 码率与原版一致。

不能据此关闭 V-03。实机外部目录授权、非合成复杂标签、真实 GPU 显示和长期内存仍需验收。01 的取消保护已通过单测，当前页面没有取消入口。默认开启前建议先确认 WAV 标题处理，复核千首内存和扫描后主线程任务，保留 TypeScript 自动降级。

补测[Worker 运行时异常与超时](product-faults.jsonl)。替换隔离测试返回的 Worker 脚本，分别让它在收到消息后抛错或不响应。两种情况都关闭线程并自动恢复 TS，含 1 个坏 WAV 的 17 首批次导入、刷新、重载数量与字段一致。5 秒超时场景首次扫描为 5118.5 ms，每次新批次仍会重试。

## 2026-12-30 起默认启用

重新加载播放器后，下一次导入或刷新本地目录会优先使用 Rust WASM。已有 IndexedDB 快照不会自动重写。设置只对当前站点和浏览器生效。

如需临时使用 TypeScript，在播放器页面的浏览器控制台执行以下语句。

```js
localStorage.setItem('siren.experimental.wasmMetadata', '0')
```

移除设置即可恢复默认的 Rust 路径。

```js
localStorage.removeItem('siren.experimental.wasmMetadata')
```

- [01 扫描器](../../src/sources/local/scanner.ts)每个目录或单选批次创建一个会话，目录四路并发，单选串行，保留原有 ID、顺序、缺标签回退和入库路径。扫描器收到取消信号时放弃结果并释放未交付封面，未增加 UI 取消按钮。
- [07 适配器](../../src/adapters/wasm/index.ts)在未设置或值为字符串 1 时按需加载模块，其他值走 TS。存储拒绝访问、缺少 API、产物缺失、加载或线程错误、超时均使用 TS。Worker 异常时停用本批池，单个不支持的文件仅对该曲降级。原解析器始终保留。
- [Worker](../../src/workers/metadata.worker.ts)最多 4 个，每个拥有独立实例，每次最多 32 次 16 KiB 分段请求。合计 2 MiB 输入额度不限制整个浏览器的内存。封面只回传位置与 MIME，主线程从原文件切片。扫描结束即终止 Worker。WASM 文件按本地静态资源分发，不调用新端口或后端。
- [Rust 源码](../../rust/metadata-wasm/src/ranges.rs)及 Cargo.lock 可通过 `node rust/metadata-wasm/package.mjs` 重新生成可选 [metadata.wasm](../../src/adapters/wasm/metadata.wasm)。仅重建此文件需要 Rust 与 wasm32-unknown-unknown。正常开发、生产构建和离线播放不依赖 Rust。部署时一并发布 Vite 构建出的静态文件。

## 复测口径

Apple M5、16 GiB、macOS 27.2.1、Chrome 159 无头模式、1280 × 850、DPR 1。Vite 使用仓库原生产配置在内存构建，通过 DevTools 管道向隔离 Chrome 提供实际的 HTML、JS、CSS、Worker 和 WASM 文件。未注入替代解析器。在线请求返回离线响应，不使用个人浏览器或共享服务。目录选择器返回真实 OPFS 目录，不涉及外部磁盘授权。

1. [历史短样本](fixtures.mjs)每批 1000 首，10 个子目录、334 个内嵌封面。[完整时长样本](long-fixtures.mjs)每首 240 秒，混合批次为 24 bit WAV、FLAC、VBR MP3、带 3000 × 3000 JPEG 的 MP3 各 4 首，大封面批次为 12 首。每组 4 轮，新开独立浏览器，交替先后顺序。文件预生成不计时。
2. 在实际页面选择本地管理、点击导入文件夹、选择根目录，再刷新一次。扫描时间从点击到按钮恢复可用且有目录，用页面状态观测，约 12 ms 轮询粒度。列表时间从点击到提示消失、自动选择根目录、确认全部行存在且首行在视口并等待两个动画帧，含页面提示和过渡。保存时间取 IndexedDB 写事务完成。列表与保存并发，不能相加。
3. 重载进入页面，自动选择本地管理与根目录。重载首屏从导航开始计至首行可见。另记录首个内容绘制 FCP。已有快照恢复不会重新解析。1000 行实际滚动容器用 requestAnimationFrame 驱动 2 秒往返，确认滚动至少 90% 行程，统计帧回调频率与最大间隔。无头浏览器帧回调不能代表所有显示器的实际呈现。
4. 物理内存取 macOS 独立 Chrome 进程树 ri_phys_footprint 采样和。基线在应用载入后、进入本地管理前，峰值覆盖首次导入、刷新、显示和保存，不含随后滚动与重载。末次增量在刷新结果显示且保存结束后采集。采样每次休眠 3 ms，峰值可能低估。未强制 GC。长任务由 PerformanceObserver 按开始时刻归入扫描或后续展示/保存阶段。
5. 核对每批写入次数和真实 Worker 返回计数。检查目录根来源、唯一 ID、顺序、字段及 320 × 320 JPEG 缩略图 SHA-256。跨独立配置只规范化随机根前缀，同一配置重载前后精确核对根键和记录。故障组在混合批次额外加入损坏 WAV，验证回退、后续曲目、重复刷新和重载。

## 命令

在项目根目录运行。依赖现有的 Node、Chrome、FFmpeg、FFprobe 和 macOS Clang。使用独立输出名以保留归档。

```sh
node tests/wasm/product.mjs all > tests/wasm/recheck.jsonl
node tests/wasm/product.mjs fallback > tests/wasm/recheck-fallback.jsonl
node tests/wasm/product.mjs faults > tests/wasm/recheck-faults.jsonl
node tests/wasm/product-report.mjs recheck
```

直接执行 `node tests/wasm/product-report.mjs` 校验本次归档并输出 Markdown 表格。
