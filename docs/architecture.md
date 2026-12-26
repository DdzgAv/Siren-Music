# 架构说明

> 2026-12-25 更新。默认在线网关已迁至 FastAPI。

## 1. 总览

```
┌──────────────────────── Browser（Vue 3 + TS）─────────────────────────┐
│ views ──► stores ──► core/player（状态机 + 队列 + 音频主时钟）          │
│                          ├── adapters/AudioEngine（<audio>）           │
│                          └── adapters/VideoEngine（<video>）           │
│                                                                       │
│ sources/                                                              │
│   ├── LocalSource ──► adapters/fs（目录句柄）                          │
│   └── HttpSource  ──► /api（BFF，M7）                                  │
└───────────────────────────────┬───────────────────────────────────────┘
                                │ 可选
                    ┌───────────▼────────────┐
                    │ BFF（FastAPI）          │ 登录/cookie/回退/归一
                    └───────────┬────────────┘
                                │
                    ┌───────────▼────────────┐
                    │ KuGouMusicApi          │
                    └────────────────────────┘
```

## 2. 分层与职责

| 层 | 目录 | 职责 | 依赖规则 |
|---|---|---|---|
| 领域 | `core/` | 播放状态机、队列、音源接口与注册表、歌词解析 | **不依赖** Vue / Pinia / DOM |
| 音源 | `sources/` | 实现 `MusicSource`：本地、在线 | 只依赖 `core/source/types` 与 adapters |
| 适配 | `adapters/` | 封装浏览器差异：目录选择、音频、视频 | 可依赖 DOM |
| 服务 | `services/` | 元数据、IndexedDB 存储 | 可依赖 adapters |
| 状态 | `stores/` | UI 状态聚合 | 可依赖 core/services，不写算法 |
| 视图 | `views/` `components/` | 渲染与交互 | 只依赖 stores/components |

## 3. 关键接口

`src/core/source/types.ts`：

- `Track` 的 `id` 是业务标识。新本地记录使用 `local:/来源标识/相对路径`，`nativeId` 保留相对路径。酷狗曲目的 ID 沿用上游哈希。
- `MusicSource`：`init / list / getTrack / getStream / search? / refresh? / dispose?`
- `SourceCapabilities`：能力声明，UI 据此显示/隐藏功能
- `SourceContext`：注入 `storage` 与 `logger`，避免音源直接依赖全局

新增音源 = 实现接口 + `sources/index.ts` 注册，播放器不改。

### 异步操作与存储

- `getStream(track, signal?)` 允许调用方取消取流。HTTP 音源把信号传给 fetch。本地读取完成时若请求已过期，PlaybackSession 立即释放该流。每个播放器实例独占一个会话。
- 载入先取消旧请求、卸载旧音频并释放 URL。播放请求从取流到浏览器触发 playing 共用 10 秒超时。连续 3 次失败暂停。登录类失败按当前顺序跳到其他音源，最多找一圈。
- 恢复位置只用于同一曲目。手动导入歌词和切歌都会使旧歌词结果失效。关键词和歌手选择分别计数，分页结果只能写回原查询。
- 曲库快照依次保存普通曲目对象、原生句柄及按相同顺序排列的 `rootKeys` 和 `fileKeys`。重选时通过 `isSameEntry` 判断文件身份。旧快照按唯一匹配保留原 ID，无法确认来源时提示重新授权或重新导入。
- `services/library-persistence.ts` 串行保存，避免较慢的缩略图转换覆盖新快照。写入异常由界面提示。IndexedDB 中的曲库快照不含音频文件。
- 队列快照只保留酷狗 HTTP(S) 封面地址。`useQueueCovers` 从本地曲库同步本地封面，缺图的酷狗曲目优先匹配收藏和歌单，再使用搜索结果中的相同歌曲 ID。更换队列后忽略迟到的响应。
- 视频浮层沿用音频主时钟。点击画面调用 player.toggle，滑杆触发 player.seek 并用 resolveVideoTime 换算片段偏移。退出只禁用当前视频绑定。

## 4. 数据流

```
用户点"选择文件夹"
  → adapters/fs.pickMusicDirectory()（showDirectoryPicker）
  → sources/local 扫描（最多四个并发解析任务）
  → libraryStore.addTracks()
  → LibraryView 渲染曲库
  → 播放：getStream() → Blob URL → AudioEngine
```

## 5. 关键设计决策

| 决策 | 原因 |
|---|---|
| 不用 UI 组件库 | 工业风需要完全控制样式；也避免体积与主题冲突 |
| 音频用 `<audio>` 而非 Howler | 少一层黑盒，便于讲清原理与做同步 |
| 音源两层抽象（前端 `MusicSource` + 后端 `Provider`） | 换在线源只改 BFF，前端零改动 |
| 本地优先 | 在线接口受风控/版权影响，答辩演示必须可控 |
| 目录句柄存 IndexedDB | 浏览器唯一可行的持久化方式；刷新后需重新授权 |

### 在线音源网关

浏览器通过 Vite 的 `/api` 代理访问绑定在 `127.0.0.1:8787` 的 FastAPI。`server/bff/app.py` 注册路由并统一错误响应，`kugou.py` 通过异步 HTTP 客户端调用 KuGouMusicApi（默认 `127.0.0.1:3000`）。`session.py` 将酷狗登录态保存在服务端，沿用 `server/.session.json` 格式。启动入口采用单进程，登录态与歌词缓存由该进程共享。

搜索、歌手、取流、歌词、二维码和登出沿用原有前端路径与 JSON 字段。上游请求设置超时，传输失败返回 `502` 与 `message` 字段。非同源浏览器请求仅允许本机 HTTP 来源。`/api/docs` 提供互动接口文档，`pnpm test:server` 使用模拟上游验证接口行为。

FastAPI 检查正整数页码和每页条数、非负毫秒时长及非空二维码标识。参数异常返回 400，登录校验返回 401，无歌词候选返回 404，上游异常或缺失有效正文返回 502。歌词候选及下载接口允许上游同时返回 status=200 和 errcode=200。合法空搜索返回 200。健康探测限时 2 秒，业务操作总限时 9 秒，包含二次查询与音质回退。歌词缓存按曲目及专辑音频标识区分，最多 256 条，30 分钟过期，优先淘汰最近最少使用的条目。

## 6. 已实现 / 未实现

已实现：

- Vite + Vue 3 + TS + Pinia + Vue Router（history）
- 顶部导航、底部播放条、空状态、设置页
- `MusicSource` 接口、注册表、`localSource`
- 目录选择适配器（`showDirectoryPicker`，带能力检测）
- **M2：递归扫描、并发解析、元数据/封面、列表展示、扫描进度**
- **M3：AudioEngine、状态机、队列与四种模式、进度/seek、队列抽屉、快捷键、失败跳过**
- **M4：歌单与收藏（localStorage）+ 添加歌曲弹窗**
- **M5：LRC 解析与同名歌词索引、全屏歌词页、点击跳转、手动导入**
- **M6：视频片段绑定、音频主时钟同步、150ms 漂移校正、后台暂停**
- **M7：BFF（health/search/取流/歌词/扫码登录）+ HttpSource + 在线搜索页；登录态持久化**
- **M8：曲库快照（IndexedDB）+ 根目录句柄 + 重新授权与文件索引重建；队列/进度快照（localStorage）**
- Vitest 单测（format、registry、scanner 合成 WAV）、ESLint、Prettier、构建

未实现（按里程碑）：

- M2 剩余：增量索引、虚拟列表
- M8：E2E、部署

## 7. 已知约束

- `showDirectoryPicker` 仅 Chromium 支持，且需 secure context（`localhost` 例外）。
- 刷新后目录授权失效，需用户手势重新授权（浏览器安全模型）。
- TypeScript 固定 5.9.x（vue-tsc 3.x 不兼容 TS 7）。
- 8080 可能与本机其他服务冲突；开发时可用 `--port 8081`。

## K 歌会话和录音

- 播放页和 K 歌页共用 `PlaybackPanel` 与 `SyncedLyrics`，从 player 读取曲目和进度，点击歌词和拖动都调用同一 seek。K 歌页负责会话和退出保护，`KaraokeConsole` 显示麦克风、混音和录音控制。
- `adapters/audio/microphone.ts` 的 `observeMicrophones` 订阅设备变化，只提交最新枚举结果。所选设备消失或采集轨结束时，会话停止采集并清除无效选择。用户可重选并手动开启，离开时解除订阅。
- 播放器持有主时钟，K 歌页用当前进度定位 LRC。音频适配器对本地文件和同源可处理音轨建立 Web Audio 链，原唱和估算伴奏共用播放元素，靠增益切换保留进度。跨域音源走独立的普通播放元素，允许跟唱和仅人声录音。
- 麦克风增益和音效用于监听，录后调音从增益前的干声开始。实时监听默认关闭，独立接到耳机或扬声器。等待授权时退出或超时时会停止迟到的采集流。录制中离开页面会等待最终音频数据和本地事务完成，再清理设备并恢复播放设置。
- 最终作品保存在当前浏览器的 `hydrogen-karaoke` IndexedDB 中。`recordings` 保存摘要，`audio` 按同一 ID 保存 Blob。保存和删除在同一事务内更新相关对象仓库。`/recordings` 仅在回放时载入对应音频。录音数据驻留浏览器，应用无新增录音 API。

### 本机分离和分轨导出

共享伴唱独立于常规录音。/karaoke/live 使用独立 AudioEngine 和麦克风混音总线。/karaoke/source 只挂载音源页，避免重复恢复及持久化播放队列。同源窗口通过 postMessage 核对窗口引用、来源和随机会话标识。专用页面只播放用户提供的文件或本次 Demucs 临时结果。

共享由用户手势触发。shared-tab.ts 对画面轨核对浏览器标签页类型、Capture Handle 的来源及会话 ID，只把音频轨接到 Web Audio。实时消音以左右声道均值估计中央声道，衰减中频并回填低频和高频。AI 预处理模式跳过该衰减。停止、导航或身份改变时结束采集。共享录制从消音前的独立节点获取参考轨。AI 预处理时共享流始终为伴奏，音源页将用户原文件临时提供给同源主页面作为同步监听。仅写入 recordings 和 audio。

#### 提交与调音

- AudioEngine.recordingSource 返回独立录制节点。已载入的本机伴奏由 StemPlayer 跟随播放元素，切换时重新绑定。无预处理的本地歌曲从原始音频节点取参考轨。未关联的跨域歌曲不接入参考轨。
- KaraokeConsole 仅在提前提交时打开结束对话框。PlaybackSession.onRecordingEnd 录制时消费自然结束事件，共享会话使用音源页 ended。useKaraokeRecording.submit 等待两路最终数据，随后将 KaraokeTake 一次性交给 /karaoke/mix。异常中断和直接离开走 finish，在浏览器内使用已有伴奏或声道消音收尾。
- prepareTake 仅将授权音乐参考轨转为 WAV 交给本机分离接口，麦克风音频仅供浏览器合成。服务不可用则尝试左右声道相减，单声道无法消音时提示仅人声。RemixEditor 复用同一音频图试听和离线渲染。初次自动保存与后续保存共用录音 ID，下载使用当前参数生成的 WAV。新流程不向 stems 写入数据。

#### 常规伴奏分离与缓存

- 本地曲库按模型版本和已授权文件的 SHA-256 查缓存。酷狗曲目按模型版本、来源和小写曲目 Hash 查缓存，首次关联只接受手选的本机文件。已知时长时检查差值不超过 2 秒。未命中时，向 `http://127.0.0.1:8787/api/karaoke/separate` POST 原始文件字节，类型为 `application/octet-stream`，不发送凭据，不接受重定向。响应为 `audio/wav` 立体声 PCM16，44.1 kHz。客户端切歌和离开时取消请求，丢弃过期结果。
- FastAPI 校验本机 Host、Origin、类型及 128 MiB 上限，每个服务进程只允许一个分离任务。独立 Python 子进程在临时目录读取最多 600 秒的单声道或双声道文件，校验本地模型摘要，分段推理并叠加非人声轨。不会传入网关会话或上游地址。断连或超过 30 分钟结束推理并清理临时文件。失败响应沿用 message，409 表示忙，413 表示过大，422 表示音频不符合要求，503 表示需安装，504 表示超时。
- 酷狗进入 K 歌或切换曲目后自动查本地关联。命中时由页面持有 WAV Blob URL，传给 loadCurrent 的可选 backingUrl。PlaybackSession 仅为酷狗接受临时 Blob 底轨，保留原歌曲 ID、歌词和进度，让本机 WAV 直接驱动播放和分轨混音。队列快照不记录临时 URL。切歌或退出时释放，暂停退出时延后到下次播放才请求原唱。解除关联复用删除伴奏事务。
- 本地曲库播放时 StemPlayer 根据媒体元素的播放、暂停、缓冲和跳转事件控制 Web Audio 伴奏，偏差超过 80 ms 重新对齐。AI 模式将原唱和声道抵消路径静音。播放器总音量只影响底轨监听，独立的混音音量影响现场混音。麦克风和底轨在增益前分别接入两个 MediaRecorder，保留实际暂停和跳转产生的片段。
- IndexedDB 版本 2 保留原有 recordings 和 audio，stems 兼容旧版按录音 ID 保存的干声、底轨和录制设置。backingIndex 和 backings 按缓存键分别保存完整伴奏摘要及 WAV。历史分轨录音仍支持另存混音，分块编码立体声 WAV 并生成新 ID。录音及个人干声始终留在浏览器端。
