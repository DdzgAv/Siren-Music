"""各路由共用的 OpenAPI 元数据。"""
from .schemas import ErrorResponse

MUSIC = '酷狗 · 搜索与播放'
ACCOUNT = '酷狗 · 会话'
VIDEO = 'B 站 · 视频'
BILI_ACCOUNT = 'B 站 · 扫码与会话'
KARAOKE = '本机 · AI 伴奏'

TAGS = [
    {'name': MUSIC, 'description': '先搜索曲目，再用曲目 id 和 meta.albumAudioId 获取播放地址或歌词。'},
    {'name': ACCOUNT, 'description': '酷狗会话由本机网关进程共享，退出会影响使用同一网关的播放器。'},
    {'name': VIDEO, 'description': '先解析投稿，再用返回的 id 和 cid 获取授权的纯画面轨。'},
    {'name': BILI_ACCOUNT, 'description': '会话按浏览器隔离。扫码与轮询需使用同一浏览器，POST 须带 X-WMP-Video: 1。'},
    {'name': KARAOKE, 'description': '仅在本机回环地址处理用户有权使用的音频，使用本机 HTDemucs 模型。'},
]

DESCRIPTION = """本地播放器通过同源 /api 访问网关。时间单位请以各字段说明为准。

业务错误返回 JSON 对象 `{"message": "错误提示"}`，请按 HTTP 状态码判断。
二维码、播放地址和登录信息仅供本次使用，请勿复制到日志或公开文档。"""

# 保留 require_local 的 403 语义，避免 FastAPI 将缺少标记当成普通参数错误。
VIDEO_POST = {'parameters': [{
    'in': 'header', 'name': 'X-WMP-Video', 'required': True,
    'description': '播放器请求标记，固定为 1',
    'schema': {'type': 'string', 'enum': ['1'], 'default': '1'},
}]}

BINARY = {'schema': {'type': 'string', 'format': 'binary'}}


def errors(descriptions: dict[int, str]):
    # 网关将参数校验错误转换为 400，不能让 Swagger 自动宣称返回默认的 422 结构。
    return {
        '4XX': {'model': ErrorResponse, 'description': '请求参数、权限或资源错误'},
        **{code: {'model': ErrorResponse, 'description': text} for code, text in descriptions.items()},
    }
