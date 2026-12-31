# 03 K 歌 · M12-05 同源 HTTPS 分离

基线 main a71fc71。开始检查浏览器分离入口、FastAPI 分离路由和相关测试。保留本机路径，只对明确配置的 HTTPS 站点开放远程模式。未改共享配置或启动共享服务。接口契约、架构和部署配置交总控协调。

## 工作区完成

浏览器在 localhost、127.0.0.1 保持原回环路径。其他站点须使用 HTTPS，每次发送前确认目的站。授权音乐或伴唱参考片段可传至自管站点，麦克风干声和最终混音仍在浏览器处理。录后自动分离取消或失败时，沿用声道消音降级。未更改酷狗音源获取方式。

## 部署

在自管服务器上准备模型，执行 pnpm demucs:setup。将以下变量设为网关进程环境变量，替换为实际站点源，含非默认端口，不含子路径。未设置时保留本机限制。示例命令如下。

```sh
WMP_DEMUCS_ORIGIN=https://sing.example pnpm server
```

通过同一 HTTPS 站点提供前端构建产物和反向代理。下例放在已配置 TLS、登录鉴权和限流的 Nginx server 中。仅允许受信任的代理访问网关，保留 Origin，覆盖转发协议。来源检查不能替代身份认证。不要将共享账号网关整体暴露到公网。

```nginx
location = /api/karaoke/separate {
    client_max_body_size 128m;
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_request_buffering off;
    proxy_buffering off;
    proxy_read_timeout 1900s;
}
```

## 验证与交接

- pnpm typecheck、pnpm test（180 项）、pnpm lint、pnpm build、pnpm test:server（143 项）、git diff --check 通过。新增远端确认与取消、域名和端口、HTTPS、默认关闭及来源拒绝测试。
- 进程内模拟 HTTPS ASGI 请求，真实 HTDemucs 处理 4 秒合成音，返回 HTTP 200、705644 字节、44.1 kHz 双声道 PCM16 WAV。未进行真实公网 TLS、反向代理、外设或多用户负载验收。
- 交总控汇总契约与架构。POST /api/karaoke/separate 的路径、内容和错误格式保持不变，403 条件增加可配置 HTTPS 同源例外。上线前由部署者配置域名、证书、鉴权及限流，并确认远程处理的隐私说明。没有修改共享 Git 暂存区。
