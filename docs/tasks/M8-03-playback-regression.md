# 曲库、播放器和 FastAPI 异常回归

状态为已实现，真实上游联调待补。沿用 M3、M5、M7、M8 的需求与接口。K 歌设备切换留待专项重构。

| 场景 | 原因与处理 | 回归文件 |
|---|---|---|
| 保存曲库后刷新丢失更改 | Pinia 代理无法写入 IndexedDB。拷贝曲目及 meta，按操作顺序写入，提示存储失败。 | tests/unit/library-regression.spec.ts |
| 两个目录有同名歌曲、授权部分失败 | 相对路径冲突。改用独立来源标识，逐来源恢复，旧数据只接受唯一匹配。 | tests/unit/library-regression.spec.ts |
| 快速切歌、清空队列后旧曲复播 | 旧请求可修改新状态。取消旧请求，隔离并释放迟到的资源。 | tests/unit/player-races.spec.ts |
| 缓冲超时、在线登录失败 | playing 缺少 LOAD 转移，计时结束过早，登录失败阻塞其他音源。改由实际播放事件清除超时并按队列规则跳过。 | tests/unit/player-races.spec.ts |
| 断点串歌、手动歌词被覆盖 | 未校验所属曲目与操作顺序。切歌重置待恢复位置，手动操作优先。 | tests/unit/player-races.spec.ts |
| 关键词、歌手、分页乱序 | 旧回调覆盖新查询。仅当前操作可以更新列表、加载状态和错误提示。 | tests/unit/search-races.spec.ts |
| 搜索失败误报、无效歌词进入缓存 | HTTP 成功和业务成功混淆。检查业务状态及结果结构，按曲目和专辑缓存有效正文。 | server/tests/test_gateway_edges.py |
| 健康检查、取流回退、二维码、参数和超时 | 校验响应和参数，遍历有效候选，为多步操作设置总时限，保持统一 message 响应。 | server/tests/test_gateway_edges.py |

## 验收

运行 `pnpm typecheck && pnpm test -- --run && pnpm lint && pnpm build && pnpm test:server`。

在独立 Chrome 环境用静音 WAV 检查同名文件、快照读写、恢复句柄、重扫与删除，控制请求返回顺序验证搜歌和切歌。浏览器私有文件系统可验证句柄序列化，外部目录授权弹窗仍需手工验收。后端使用 HTTPX 模拟上游和临时会话文件，真实扫码、在线曲目可用性与上游字段变化需另行核对。
