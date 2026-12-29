# M13-01 · Rust 按需读取与 Worker 预算

2026-12-29，main `c7d1247`，07 独立实验。设备、环境与[长音频压力测试](STRESS.md)一致，Apple M5、16 GiB、macOS 27.2.1、Chrome 159 无头模式、Node 26.1.0、FFmpeg 9.0.2、Rust 1.101.0、Lofty 0.26.0、music-metadata 12.2.3。

## 结论

建议将 E 交给 00、01 评估默认关闭的产品试验，生产继续用原解析器。16 首混合批次首次中位数从 A 的 39.60 ms 降至 E 的 11.45 ms（降低 71.1%），四次扫描的峰值增量从 137.64 MiB 降至 19.24 MiB（降低 86.0%）。解析请求从整读的 572449640 字节降到 459776 字节。E 的收益包含跳过音频和图片正文、按需读取、调度及解析实现差异，不可当成语言本身的加速比。

- 并非所有场景均领先。首次 FLAC 批次原版 4.70 ms、E 6.35 ms。1000 首短文件首次中位数 C 173.05 ms、D 201.40 ms、E 225.45 ms、A 1326.00 ms。短样本 E 发生 2002 次读取，读取字节较少仍需支付多次请求的成本。尚未验证产品交互、首屏、FPS、外部授权目录和真实曲库，V-03 保留。
- 混合批次连续 20 次，E 的峰值增量中位数为 36.70 MiB，C 为 376.86 MiB，D 为 395.22 MiB。上轮无总预算的 C、D 对应数据为 1261.30 和 1095.14 MiB。两轮间同时修改了预算、封面传递和码率计算，不能将差值单独归功于预算。限制并发会让大文件等待额度，因此整读延迟仍高。
- 两种 VBR MP3 在 A/C/D/E 的时长均为 240.024 秒，码率分别为 82645.33546645 和 82646.93530647 bps，归档精度内一致。短样本 Rust 正确读取 167 个 WAV 中文标题，保留与原版乱码的差异。其余字段与 334 张封面内容一致。
- 重现旧故障的同条件连续 20 次大封面实验，C、D 在末次分别从上轮 36/36 失败恢复为 36/36 成功，E 也为 36/36 成功。三组均无重试。每轮末次校验和逐次校验分开计时。

- 逐次取图组每种方案读取并核验 720 张 JPEG，合计 2880/2880 成功。计入读取和 SHA-256 后，E 首次 63.10 ms、重扫 52.70 ms，峰值增量 209.58 MiB。A 分别为 104.80 ms、90.40 ms、227.36 MiB。E 的实际取图内存成本明显高于只返回 URL 的情况。部分结束增量为负，代表系统回收后低于本轮初始基线。
- 合计 952 次扫描，正常样本无回退、未观测到 ≥50 ms 主线程长任务。独立异常样本按预期回退。首次与重扫未包含生产渲染，禁止以此关闭 V-03。

## 实验设计

|组|路径|输入预算|
|---|---|---|
|A|主线程原版 parseBlob|原解析器内部按需读取|
|C|Rust WASM 整读，含本轮码率与封面修复|所有在途整读文件合计 96 MiB|
|D|TypeScript Worker 整读，含本轮封面修复|同 C|
|E|Rust WASM 分段解析，Worker 使用 FileReaderSync 读取指定区间|每首最多 32 个 16 KiB 窗口，4 路合计最多 2 MiB 预留|

- [Rust 解析器](../../rust/metadata-wasm/src/ranges.rs)按需请求字节。WAV 跳过 PCM 数据区，FLAC 跳过填充和图片正文，MP3 读取 ID3 帧头、文本、APIC 描述、音频头和尾标签标识。Worker 只在同步调用期间写入 WASM 已分配的窗口。无文件访问权限的 Rust 模块只处理字节。
- [Worker 池](pool.mjs)在分配任务前按字节申请额度，按 FIFO 排队，在 finally 归还。C/D 测大文件时将单文件上限显式提高到 96 MiB，平时仍为 32 MiB。两首大无损文件不能同时整读。E 对短于 512 KiB 的文件按文件大小预留，每次只持有一个读取窗口。额度约束输入，不包括 V8 堆、WASM 常驻内存、Blob 存储或原版回退。实际物理内存由独立进程树采样测量。
- [封面传递](worker.mjs)优先返回文件中的起止位置和 MIME。E 从标签直接得到位置，C/D 在已读字节中核对图片内容，找不到原始位置时转移独立 ArrayBuffer。主线程从源文件切片或转移结果创建 URL，重扫前、取消和比对结束后释放。旧实验中 Worker 构造 Blob 再跨线程传递的路径已移除。复测验证了替换路径的效果，没有证明 Chrome 内部根因。
- MPEG-1 Layer III 的 Xing 使用剔除 ID3 标签后的音频字节数乘 8 除以帧时长。带 Info 的 CBR 仍按头部标称码率。E 遇到不支持的标签、无有效帧计数、非支持编码、超出窗口限制或 ≥2 GiB 的文件时回退原解析器。未覆盖所有 MP3、WAV、FLAC 变体，尤其是 VBRI、复杂 ID3 组合、多值和非 UTF-8 标签。
- [短样本](fixtures.mjs)为 1000 个两秒文件，OPFS 上计时，用首轮 A 对照每个字段、顺序、ID 及 334 张封面的 MIME 和 SHA-256。额外验证同名隔离、单个坏文件、取消、Worker 异常与 WASM 加载回退。
- [长样本](long-fixtures.mjs)含 4 分钟 WAV ×4、FLAC ×4、VBR MP3 ×12 和嵌入 3000×3000 JPEG 的 MP3 ×12。混合批次取每类 4 首共 16 首。每轮重建相同模板，校验与上轮的文件大小、FFprobe 参数和封面哈希。文件由本地浏览器文件输入框选取，目录句柄模拟。每个批次独立运行，无上一次扫描的元数据缓存。
- 常规长样本每组 4 轮，每轮首次及连续 3 次重扫，轮换先后。连续压力组每组 3 轮，每轮 20 次，复现旧测试的末次取图方式。另设强校验组，在每次扫描中取回 12 张 JPEG 的完整字节并逐张核对 SHA-256，耗时和峰值均包含取图与校验。尚未解码、渲染和写入 IndexedDB。普通计时只到曲目数组返回，封面实际使用成本需参考强校验组。
- 启动含 Worker 创建和 WASM 编译实例化，资源已在本机内存，不含下载。重扫先取轮内中位数再取轮间中位数。耗时表括号显示各轮范围。处理、读取、额外等待为首次累计毫秒，四路重叠。额外等待含预算排队、回传和 URL 创建，不等于纯消息复制耗时。输入字节为解析器请求量，不包含后续取图或系统预读。
- 使用 macOS libproc 逐次汇总本次独立 Chrome 及子进程的物理占用，采样后休眠 3 ms。峰值增量为整轮最大值减去启动 Worker 前最后 5 次采样的中位数，绝对峰值包含浏览器本身。结束增量在末次扫描约 290 ms 后测量。采样可能漏掉短峰值，未强制垃圾回收。短样本不采集进程树内存。

## 复测

从仓库根目录执行。使用 macOS、Chrome、Clang、Rust wasm32-unknown-unknown 以及现有 Node、FFmpeg、FFprobe 环境。测试在独立浏览器与临时目录中完成，未开监听端口。末行统计脚本默认读取本轮归档，参数用于读取另存的复测数据。

```sh
cargo test --locked --all-features --manifest-path rust/metadata-wasm/Cargo.toml
node --test tests/wasm/budget.test.mjs
node tests/wasm/stress.mjs --ranges > tests/wasm/recheck-long.jsonl
node tests/wasm/stress.mjs --ranges --sustained > tests/wasm/recheck-repeat.jsonl
node tests/wasm/stress.mjs --ranges --sustained --verify-covers > tests/wasm/recheck-verify.jsonl
node tests/wasm/compare.mjs --ranges > tests/wasm/recheck-short.jsonl
node tests/wasm/range-report.mjs recheck
```

原始数据：[长音频](range-long.jsonl)、[连续扫描](range-repeat.jsonl)、[逐次取图](range-verify.jsonl)、[短样本](range-short.jsonl)。[汇总明细](RANGE-DATA.md)由 range-report.mjs 生成。前两轮历史数据未覆盖，旧命令重跑会使用本次修复后的 Worker。
