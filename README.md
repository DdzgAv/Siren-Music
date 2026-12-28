# Siren Music · 多音源音乐播放器

基于 Web 的音乐播放器，毕业设计项目。本地文件夹为主音源，在线音源通过自建网关接入，支持视频时间轴同步。

**当前已支持 M12 本地 K 歌、AI 伴奏与录后混音**（首页队列网格、拖拽合并歌单、歌单页集中管理、收藏歌曲/歌单；曲库/队列/进度可恢复；在线源已通）。

## 快速开始

完整服务由酷狗 API、FastAPI BFF 和前端组成。安装 [uv](https://docs.astral.sh/uv/getting-started/installation/) 后执行：

```bash
pnpm install
pnpm start:all
```

然后打开 **http://localhost:8080**。

```bash
pnpm status:all   # 看三个服务是否在跑
pnpm stop:all     # 仅停止本项目可核验的托管服务
```

> 如果只想跑本地曲库（不要在线音源）：`pnpm dev`。
> 服务日志在 `.run/`，端口分别是 3000 / 8787 / 8080。uv 会准备 Python 环境并按 `server/uv.lock` 安装依赖。
> `pnpm status:all` 区分本项目托管、端口占用但未托管和未监听。新版只管理由本工作区 `pnpm start:all` 启动并成功登记的服务。旧 PID、手动启动及端口冲突均不接管。要切换旧服务，请在原启动终端确认归属后用 Ctrl+C 停止。

## K 歌与本地 AI 伴奏

### 共享伴唱（只保存混音）

1. 在桌面 Chrome 或 Edge 的普通窗口打开 [共享伴唱](http://localhost:8080/karaoke/live)，也可以点「K 歌 → 共享伴唱」。没有选歌时点底栏麦克风直接进入。
2. 点「打开授权音源页」，选择本人创作或有权处理的音频。也可以回到伴唱台使用当前已导入的本地歌曲。默认在浏览器实时削弱立体声中心人声，可调消音强度。单声道或原唱残留明显时，可在选文件前勾选本机 Demucs 预处理，安装步骤见下文。
3. 回到伴唱台点「共享标签页音频」，只选刚刚打开的「Siren Music 授权音源」，勾选同时分享标签页音频。不要选择整个屏幕或窗口。每次需要重新授权。
4. 戴上耳机，开启麦克风并开始录音。按下方第 3、4 步提交并调音。停止共享会结束录音和麦克风。共享模式只保存混音，离开后释放临时音轨。

### 普通 K 歌和可选 Demucs 安装

首次使用在项目根目录执行 `pnpm demucs:setup`。uv 会在 `server/separator/.venv` 安装 Python 3.12、PyTorch 和 [Demucs](https://github.com/facebookresearch/demucs)，下载约 80 MiB 的 HTDemucs 权重到 `.run/demucs` 并校验。首次安装需要网络，模型就绪后可离线分离。普通播放和估算伴奏不需要模型。

只使用本地音乐时，用两个终端分别启动 `pnpm server` 和 `pnpm dev`。使用现有完整服务时无需重复启动。打开 [localhost:8080](http://localhost:8080)，本地分离服务固定连接 127.0.0.1 的 8787 端口。

**酷狗在线歌曲**。选中酷狗歌曲进入 K 歌，点击「关联本地音频并生成伴奏」，选择同版本、已获授权的 WAV、MP3 或 FLAC。文件限 128 MiB、10 分钟，已知时长时允许与曲目相差最多 2 秒。系统只将选中的文件送往本机 Demucs。生成后自动切换到 AI 伴奏，保留播放进度。若想从头唱，先拖到开头。

同一浏览器、同一站点再次进入该曲目的 K 歌页时，自动加载本机伴奏。原唱仍需在线取流。更换版本时先点「解除关联」，这会删除该曲目的伴奏缓存，已保存的录音不受影响。演唱和录后调音见下面第 3、4 步。

**本地歌曲与录音**

1. 导入并播放本地 WAV、MP3 或 FLAC，进入 K 歌。支持常用采样率的单声道和立体声，限 128 MiB、10 分钟以内。
2. 开启麦克风，点「开始录音」。左侧「原唱」能听到原歌手，「伴奏」会削弱原唱。想在演唱前使用 AI 伴奏，可点「Demucs · 预先生成 AI 伴奏」并等待本机分离。手动生成的完整伴奏会缓存在浏览器。
3. 右侧点「确认提交」，在弹窗中选择「结束并提交」或「继续演唱」。歌曲自然结束直接进入调音。即使全程听原唱，作品也优先使用已加载的伴奏。没有现成伴奏时，系统自动将授权音乐片段交给本机 Demucs，临时伴奏不入库。服务不可用时改用声道消音，可能残留原唱。未关联的跨域歌曲仅录人声。
4. 调音页自动保存初版。点「试听混音」，拖动人声、背景伴奏、混响和延迟。「保存作品」更新「我的录音」中的这一首。「导出 WAV」同时更新作品并下载双声道 16 位 WAV 文件。

新录音只保存混音，离开调音页后释放临时分轨。旧版已保存分轨的作品仍可在「我的录音」里调音。清理站点数据可能丢失作品，请下载重要文件备份。删除伴奏缓存不影响已录作品。

## 脚本

| 命令 | 作用 |
|---|---|
| `pnpm start:all` | 一键启动酷狗 API + BFF + 前端 |
| `pnpm stop:all` | 仅停止身份核验通过的托管服务 |
| `pnpm status:all` | 查看端口与 BFF 健康状态 |
| `pnpm dev` | 只启动前端（8080） |
| `pnpm build` | 类型检查 + 生产构建 |
| `pnpm preview` | 预览构建产物 |
| `pnpm typecheck` | vue-tsc |
| `pnpm test` | Vitest 单测 |
| `pnpm lint` | ESLint |
| `pnpm format` | Prettier |
| `pnpm server` | 启动 FastAPI BFF（:8787，在线音源用） |
| `pnpm test:server` | 运行 FastAPI 接口测试 |
| `pnpm server:node` | 回退运行旧 Node.js BFF（先停止 FastAPI） |

## 在线音源

在线搜索需要 KuGouMusicApi 和 FastAPI BFF。`pnpm start:all` 会自动拉起它们。FastAPI 的接口文档位于 `http://127.0.0.1:8787/api/docs`，配置可参考 `server/.env.example`。本地音频仍由浏览器授权后读取。

第一次使用需要准备 KuGouMusicApi：

```bash
git clone https://github.com/MakcRe/KuGouMusicApi.git ~/Desktop/KuGouMusicApi
cd ~/Desktop/KuGouMusicApi
pnpm install --prod
cp .env.example .env
# 编辑 .env：platform=lite，并填固定的 GUID / DEV / MAC / WEBGL
```

如果 KuGouMusicApi 不在 `~/Desktop/KuGouMusicApi`，用：

```bash
KUGOU_API_DIR=/你的路径/KuGouMusicApi pnpm start:all
```

设备标识建议固定，否则扫码登录容易失败：

```ini
platform='lite'
KUGOU_API_GUID='3f2e8a9c-1b2d-4c5e-8f90-123456789abc'
KUGOU_API_DEV='a1b2c3d4e5'
KUGOU_API_MAC='AA:BB:CC:DD:EE:FF'
KUGOU_API_WEBGL='9655615838832711846'
```

- 顶部 SEARCH 输入关键词回车 → 在线结果页（歌手圆圈 + 歌曲分页）
- 未登录只能搜索；播放需要点「登录酷狗」扫码（酷狗风控）
- 取流默认 128k（320k/无损需要 VIP，会自动回退）
- 登录态持久化在 `server/.session.json`（已 gitignore），重启 BFF 不用重扫
- 在线歌曲的歌词由 BFF 代理酷狗歌词接口，自动加载
- 搜索返回歌手列表，点圆圈选中歌手并加载其歌曲；歌曲支持「加载更多」
- 不想启用在线源：`VITE_ENABLE_ONLINE=false pnpm dev`

## 目录

```
src/
├── core/        播放器与音源抽象（与框架无关）
├── sources/     音源实现（local / http）
├── adapters/    浏览器能力封装（fs / audio / video）
├── services/    元数据、存储等
├── stores/      Pinia
├── components/  布局与通用组件
├── views/       页面
├── styles/      设计令牌与全局样式
└── utils/       纯函数
server/bff/      FastAPI 路由、酷狗适配与会话存储
server/tests/    FastAPI 接口测试
tests/unit/      Vitest
docs/            需求、架构、任务卡
```

## 环境要求

- Node 20+
- pnpm
- uv 和 Python 3.12+（启动在线网关时需要，uv 可准备 Python）
- Chrome / Edge（Safari、Firefox 不支持目录句柄）
- TypeScript 固定 5.9.x（vue-tsc 暂不兼容 TS 7）

## 文档

- [需求文档](需求文档.md)
- [架构说明](docs/architecture.md)
- [任务卡](docs/tasks/README.md)
- [论文规范](docs/论文规范.md)
- [AGENTS.md](AGENTS.md)（给 Codex 的说明书）

## 状态

| 里程碑 | 内容 | 状态 |
|---|---|---|
| M1 | 骨架：路由、布局、空状态、音源接口、测试 | ✅ |
| M2 | 本地曲库：选目录、扫描、元数据、列表 | ✅ |
| M3 | 播放器：状态机、队列、进度 | ✅ |
| M5 | 歌词 | ✅ |
| M6 | 视频时间轴同步 | ✅ |
| M7 | 在线音源（BFF） | ✅ |
| M8 | 测试与部署 | ⬜ |
