# 前端与 FastAPI 接口契约

2026-12-31 同步 M12-05。以下 16 条路由包含[需求 §6](../需求文档.md)的 9 条音乐接口、6 条视频接口和 1 条伴奏分离接口。以 [FastAPI 入口](../server/bff/app.py) 注册的路由、响应实现和[网关测试](../server/tests/)核对字段。运行实例可查看 /api/openapi.json，旧进程可能尚未加载工作区更新。

默认经前端同源 /api 代理访问。除路径参数及标注的请求体外，参数均为查询参数。常规成功响应为 JSON，文件接口另列。业务错误为 JSON 对象，字段 message 为可读字符串。前端按状态码处理，避免依赖提示全文。

| 方法与路径 | 输入 | 成功响应或约束 |
|---|---|---|
| GET /api/health | 无 | ok、provider、loggedIn、cookieNames（仅名称），看 ok 判断上游状态 |
| GET /api/search | q、limit=50、page=1 | tracks、total |
| GET /api/search/artist | q | artists |
| GET /api/artist/{artist_id}/songs | artist_id、page=1、limit=50 | tracks |
| GET /api/track/{track_id}/url | track_id、albumAudioId、quality=128 | url |
| GET /api/track/{track_id}/lyric | track_id、albumAudioId、duration=0（毫秒）、keyword | lyric |
| GET /api/login/qr | 无 | key、image |
| GET /api/login/qr/status | key | status（整数）、loggedIn |
| POST /api/logout | 无 | ok |
| GET /api/video/bilibili | link | id、cid、page、duration、title、poster、width、height，可选 author |
| GET /api/video/bilibili/session | 无 | loggedIn |
| POST /api/video/bilibili/qr | 无 | image 或已有会话的 loggedIn=true |
| POST /api/video/bilibili/poll | remember=false，界面默认显式传 true | status 取 waiting、scanned、confirmed、expired |
| POST /api/video/bilibili/logout | 无 | loggedIn=false |
| POST /api/video/bilibili/file | JSON 请求体，id 和 cid 为字符串，quality 为可选整数 | video/mp4，尺寸及画质响应头见[架构文档](architecture.md) |
| POST /api/karaoke/separate | 本机回环或显式配置的同源 HTTPS，application/octet-stream 原始音频，最大 128 MiB、600 秒 | audio/wav，来源不符 403，忙时 409，超限 413，格式错误 415 |

- q、key 不可为空，分页为正整数，时长非负。参数错误返回 400。酷狗取流需验证时返回 401，无歌词为 404，上游故障或没有可用播放地址为 502。单曲权益不足与账号验证分开提示。
- 视频 POST 要求同源并携带 X-WMP-Video: 1。两套登录状态隔离。
- [伴奏分离](tasks/M12-05-remote-demucs.md)本机回环请求不带凭据。远程模式默认关闭，启用时网关要求 HTTPS 且 Origin、配置值 WMP_DEMUCS_ORIGIN 与 HTTPS 站点来源完全一致。浏览器每次确认后才发送，允许同源凭据。两种模式均拒绝重定向，不发送麦克风干声或最终混音。
- 本次 BUG-017 和参数提示修复保留既有请求与响应结构。模拟回归不覆盖真实账号和上游可用性。

## 变更流程

1. 提出方在本端进度列出现有与目标请求、响应、错误、兼容策略和关联测试。总控核对两端调用点后登记提案，未生效内容不得混入上表。
2. 优先后端兼容旧调用，再接入前端。删除字段、改变类型、默认值或状态语义前先协调迁移。涉及定稿需求的变更先征得用户确认。
3. 双方更新各自的类型、实现及测试。总控比对 OpenAPI、实际响应和前端消费逻辑，验收后同步本表、架构、任务卡与进度。未完成联调要注明，旧接口在消费者迁移完成前保留。
