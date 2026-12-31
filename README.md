# Siren Music

**把本地文件夹和在线歌曲放进同一条播放队列。**

Siren Music 是一个用 Vue 3、TypeScript、Rust WebAssembly 和 FastAPI 构建的浏览器音乐播放器，也是一个多源音乐播放系统毕业设计。选一个音乐文件夹就能开始听歌。接入在线服务后，可以把搜索到的歌曲排在本地曲目之后，沿用同一套播放控制、歌词视图和收藏功能。

[功能截图](#功能截图) · [曲库性能](#曲库性能) · [K 歌与录音](#k-歌与录音) · [技术架构](#技术架构) · [本地部署](#本地部署) · [开发与测试](#开发与测试)

![Siren Music 首页，当前队列以专辑封面网格展示，底部为悬浮播放条](docs/readme/home.png)

在首页点击封面切歌，或把一张封面拖到另一张上创建歌单。打开播放队列可以切换顺序、列表循环、单曲循环和随机播放。刷新页面后，播放器会恢复队列和上次的播放位置。

## 功能截图

| 本地曲库 | 同步歌词 |
| --- | --- |
| [![本地曲库与音质信息](docs/readme/library.png)](docs/readme/library.png) | [![播放详情页的封面、进度与高亮歌词](docs/readme/lyrics.png)](docs/readme/lyrics.png) |
| 递归扫描 WAV、MP3、FLAC，展开多级目录，查看时长、采样率和位深。刷新时合并新增和更新的曲目。 | 自动读取同名 LRC，也可手动导入。拖动进度条时，歌词跟随音频定位。 |

| 视频曲绘 | K 歌与录音 |
| --- | --- |
| [![选择本地视频或 B 站视频，设置音频插入点和视频起点](docs/readme/video.png)](docs/readme/video.png) | [![K 歌页的原唱与伴奏切换、歌词、麦克风和录音控制](docs/readme/karaoke.png)](docs/readme/karaoke.png) |
| 选择本地视频或输入 B 站链接，分别设置歌曲插入点和视频起点。视频静音，画面跟随歌曲暂停和跳转。 | 选择原唱或伴奏跟唱，录完后调节人声、伴奏、混响和延迟，可导出立体声 WAV。 |

截图来自实际播放器界面。专辑封面与名称取自[塞壬唱片 Monster Siren Records 的专辑陈列](https://monster-siren.hypergryph.com/music)，仅用于界面示例，版权归原权利人所有。曲目时长、音质和示例歌词为演示数据。Siren Music 是独立毕业设计，与塞壬唱片无隶属关系，仓库不提供这些专辑的音频。

## 曲库性能

导入文件夹时，浏览器默认使用 [Rust 解析器](rust/metadata-wasm/)读取 WAV、MP3 和 FLAC 的标签。最多四个 [Web Worker](src/workers/metadata.worker.ts) 按需读取文件片段。音乐文件留在本机。浏览器缺少所需能力、模块加载失败或遇到不支持的文件时，[适配器](src/adapters/wasm/)会回退到 TypeScript。

- **列表按需渲染**。超过 100 首的本地列表只挂载视口附近的行，同时保留焦点、拖动和移除动画所需的行。千首样本在 1280 × 850 窗口下首屏从 1000 行降到 23 行。
- **封面复用**。相同封面共用缩略图处理结果，最多并行解码两张图。保存过程分批让出主线程，降低连续刷新时的界面阻塞。

### 千首曲库实测

下表按解析器分别比较列表与封面优化前后。耗时从点击导入计至首行可见，内存为刷新保存后 Chrome 进程树相对进入曲库前的物理内存增量。

| 解析方式 | 首行可见（优化前 → 后） | 保存后内存增量（优化前 → 后） |
| --- | ---: | ---: |
| Rust WASM（当前默认） | 1.048 → **1.001 秒** | 746.48 → **172.29 MiB** |
| TypeScript（回退路径） | 2.200 → 2.168 秒 | 646.02 → 357.86 MiB |

Apple M5、16 GiB、无头 Chrome、浏览器私有目录，使用 1000 首合成样本，取四轮中位数。优化后两组滚动均约 60 fps。主样本的 334 张内嵌封面内容相同，缓存复用率高。真实磁盘和不同封面的曲库表现会有差异。详见[对照数据与限制](tests/wasm/SAVE.md)。

<details>
<summary>切换解析器或重新生成 WASM</summary>

仓库已包含编译好的模块，日常使用无需安装 Rust。要对比同一个目录，可在当前站点的浏览器控制台执行其中一条命令，再刷新曲库。历史快照不会自动改写。

```js
// 使用 TypeScript
localStorage.setItem('siren.experimental.wasmMetadata', '0')

// 恢复默认的 Rust WASM
localStorage.removeItem('siren.experimental.wasmMetadata')
```

修改 Rust 源码后，在已安装 Rust 和 wasm32-unknown-unknown 目标的环境中运行 `node rust/metadata-wasm/package.mjs`。参见[解析器说明](tests/wasm/PRODUCT.md)。

</details>

## K 歌与录音

1. **选择音源**。从播放条进入 K 歌，使用本地歌曲或为在线曲目关联同版本的本地文件。共享伴唱可在桌面 Chrome 或 Edge 中选择授权音源标签页并共享音频。
2. **跟唱与录制**。戴上耳机，手动开启麦克风。可切换原唱和伴奏，实时削弱原唱，或用 Demucs 预先生成伴奏。
3. **录后调音**。调节人声与伴奏音量、混响和延迟，试听后导出 WAV。录后自动分离取消或失败时，可继续使用声道消音。

**音频发往哪里？** 本机模式将分离素材交给本机网关。自管 HTTPS 站点只有在配置允许的来源后才能处理远程分离，每次发送前都会提示目标站点。分离接口只接收获授权的歌曲或伴唱参考片段，麦克风干声和最终混音留在浏览器。详见[跟唱操作指南](docs/karaoke.md)。

## 技术架构

本地播放由浏览器完成。在线搜索、歌词和播放地址由 FastAPI 网关获取，浏览器使用返回的地址播放。在线服务不可用时，已授权的本地曲库仍可使用。

```mermaid
flowchart TD
    UI["Vue 3 · Pinia"] --> Player["播放状态机与队列"]
    Player --> Source["MusicSource 音源接口"]
    Source --> Local["本地音源"]
    Source --> Online["在线音源"]
    Local --> Files["浏览器授权的文件与目录"]
    Files --> Parser["元数据解析 · Rust WASM + Web Worker"]
    Parser -->|异常回退| TS["TypeScript 解析器"]
    UI --> Storage["IndexedDB · localStorage"]
    Online -->|/api| API["FastAPI · 8787"]
    API --> KG["KuGouMusicApi · 3000"]
    UI -->|视频解析与授权| API
    API --> Video["B 站视频服务"]
    UI -->|可选伴奏分离| API
    API --> Model["Demucs · 本机或自管 HTTPS 站点"]
```

- **播放核心** · [状态机与队列](src/core/player/) 独立于 Vue 和 DOM。[音源实现](src/sources/) 通过同一套接口提供曲目信息和播放地址。
- **浏览器能力** · [适配器](src/adapters/) 封装文件访问、音视频和麦克风。[存储服务](src/services/) 在当前浏览器中保存曲库快照、队列、进度和录音。清除站点数据前请导出重要作品。
- **在线网关** · [FastAPI](server/bff/) 管理上游会话、歌词缓存、取流回退和错误响应。酷狗与 B 站登录状态相互独立。在线内容的可用性取决于平台和账号权限。

更多细节见[架构说明](docs/architecture.md)和 [API 接口契约](docs/API接口契约.md)。

## 本地部署

| 使用场景 | 需要的服务 | 准备工作 |
| --- | --- | --- |
| 本地曲库、歌单、LRC 和本地视频 | 前端 8080 | Git、Node.js、pnpm、桌面 Chrome 或 Edge |
| 在线搜索、歌词、扫码登录与播放 | 前端 8080、FastAPI 8787、KuGouMusicApi 3000 | 另装 [uv](https://docs.astral.sh/uv/getting-started/installation/)，由它准备 Python 3.12 和网关依赖 |
| 本地 AI 伴奏 | 前端 8080、FastAPI 8787、本机 Demucs | 另下载模型，无需酷狗服务 |

以下命令以 macOS 为例。项目使用 [pnpm 12.15.0](package.json)，本次验证环境为 Node.js 26。建议使用同版本工具和桌面版 Chrome。启动脚本依赖 Bash、`curl`、`lsof` 和 `ps`。

### 1. 获取源码

```bash
git clone https://github.com/DdzgAv/Siren-Music.git
cd Siren-Music
pnpm install --frozen-lockfile
```

接下来按需要选择一种启动方式。后续命令均从 `Siren-Music` 根目录执行。

### 2A. 只播放本地音乐

```bash
VITE_ENABLE_ONLINE=false pnpm dev
```

打开 [localhost:8080](http://localhost:8080)，进入「本地管理 → 导入」，选择音乐文件夹或单个文件。扫描完成后，点击歌曲试听。浏览器再次要求授权时，点击「恢复访问」。

此模式无需 Python、在线账号或模型。要改用完整模式，先在该终端按 `Ctrl+C`，以便重新读取前端环境变量。

### 2B. 启用在线音源

首次运行时，把独立上游 [KuGouMusicApi](https://github.com/MakcRe/KuGouMusicApi) 放在项目旁边。以下示例固定到本项目联调使用的 `v1.6.3`。已有该目录时，可直接复用，保留原配置。

```bash
git clone --branch v1.6.3 --depth 1 https://github.com/MakcRe/KuGouMusicApi.git ../KuGouMusicApi
pnpm --dir ../KuGouMusicApi install --prod
cp -n ../KuGouMusicApi/.env.example ../KuGouMusicApi/.env
```

在 `../KuGouMusicApi/.env` 中设置 `platform='lite'`，端口使用 `3000`。建议按上游示例固定设备标识。网关的默认配置见 [server/.env.example](server/.env.example)。请勿提交本机的 `.env`、会话文件或运行日志。

```bash
KUGOU_API_DIR="$(cd ../KuGouMusicApi && pwd)" pnpm start:all
pnpm status:all
```

如果上游已位于默认的 `~/Desktop/KuGouMusicApi`，直接执行 `pnpm start:all` 即可。今后从其他路径启动时，仍需指定 `KUGOU_API_DIR`。

1. 打开 [播放器](http://localhost:8080)，在顶部搜索框输入关键词，按回车查看歌曲和歌手。部分曲目需要扫码登录或相应播放权益。
2. 打开 [代理健康检查](http://localhost:8080/api/health)。`ok: true` 表示网关能访问酷狗上游，`loggedIn` 单独表示登录状态。
3. 访问 [FastAPI 交互文档](http://127.0.0.1:8787/api/docs) 查看接口。若直连正常而代理失败，检查前端端口和 [Vite 代理配置](vite.config.ts)。

> 网关按本机单用户场景设计。请在可信网络中运行，避免将开发服务器或带登录态的网关直接暴露到公网。

### 3. 可选的本机 AI 伴奏

普通播放和实时削弱原唱无需安装模型。需要预先分离伴奏时，执行以下命令安装独立的 Python 环境、PyTorch 和 HTDemucs 权重。

```bash
pnpm demucs:setup
```

完整模式下可直接使用。若只处理本地文件，在两个终端分别运行 `pnpm server` 和 `pnpm dev`。仅选择本人创作或获授权的音频，文件最大 128 MiB、时长不超过 10 分钟。本机模式的分离请求发往回环地址。

### 4. 可选的自管 HTTPS 伴奏分离

远程模式默认关闭。部署者需在自己的服务器准备模型，将网关进程的 `WMP_DEMUCS_ORIGIN` 设为播放器的完整 HTTPS 来源（例如 `https://sing.example`，含非默认端口，不含路径）。同源代理仅开放 `POST /api/karaoke/separate`，保留 Host 和原协议，并单独配置鉴权、限流与上传限制。请勿将带登录态的整个网关公开。

参见[反向代理配置和部署边界](docs/tasks/M12-05-remote-demucs.md)。目前已有模拟 HTTPS 验证，真实公网部署仍需单独验收。

### 停止服务与排查

- **一键启动的服务** · 执行 `pnpm stop:all`。脚本只停止能核验归属的托管进程。手动启动的服务在对应终端按 `Ctrl+C`。
- **端口被占用** · `pnpm status:all` 显示“未托管”时，先核实进程归属。一键启动会跳过已占用的端口。只运行前端时可用 `pnpm dev --port 8081`。
- **启动失败** · 查看 `.run/vite.log`、`.run/bff.log` 和 `.run/kugou-api.log`。更换浏览器或端口后，原站点的本地曲库和录音不会自动迁移。

## 开发与测试

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm build
pnpm test:server
node --test scripts/services.test.mjs
```

前端使用 Vitest，网关使用 pytest 和模拟上游。服务管理测试使用临时目录与随机端口。构建产物位于 `dist/`，可用 `pnpm preview` 预览。部署静态站点时需为前端路由配置回退，在线功能还需单独配置 `/api` 反向代理。

[需求文档](需求文档.md) · [架构说明](docs/architecture.md) · [开发任务](docs/tasks/) · [已知问题](已知问题.md)
