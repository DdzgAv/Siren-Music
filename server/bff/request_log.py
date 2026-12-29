"""网关以请求为单位输出 JSON，禁止写入原始 URL、请求内容或异常文本。"""
import asyncio
import json
import logging
from datetime import datetime, timezone
from time import perf_counter_ns
from uuid import uuid4

from starlette.datastructures import MutableHeaders
from starlette.requests import ClientDisconnect
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .errors import error_response

logger = logging.getLogger('bff.request')

CATEGORIES = {
    400: 'invalid_request',
    401: 'authentication',
    403: 'forbidden',
    404: 'not_found',
    409: 'conflict',
    413: 'too_large',
    415: 'unsupported_media',
    422: 'invalid_audio',
    499: 'cancelled',
    500: 'internal',
    502: 'upstream',
    503: 'unavailable',
    504: 'timeout',
}


def log_request(scope: Scope, status: int, category: str, started: int):
    if category == 'cancelled':
        level = logging.INFO
    elif status >= 500 or category == 'stream_error':
        level = logging.ERROR
    elif status >= 400 or category == 'upstream_unavailable':
        level = logging.WARNING
    else:
        level = logging.INFO

    # 未匹配的路径也可能包含密钥或私人文件名，不回退到 scope['path']。
    method = scope['method']
    entry = {
        'timestamp': datetime.now(timezone.utc).isoformat(timespec='milliseconds'),
        'level': logging.getLevelName(level),
        'request_id': scope['state']['request_id'],
        'method': method if method in ('GET', 'POST', 'HEAD', 'OPTIONS', 'PUT', 'PATCH', 'DELETE') else 'OTHER',
        'route': getattr(scope.get('route'), 'path', 'unmatched'),
        'status': status,
        'category': category,
        'duration_ms': round((perf_counter_ns() - started) / 1_000_000, 3),
    }
    logger.log(level, json.dumps(entry, ensure_ascii=False, separators=(',', ':')))


class RequestLogMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope['type'] != 'http' or not scope['path'].startswith('/api/'):
            return await self.app(scope, receive, send)

        started = perf_counter_ns()
        state = scope.setdefault('state', {})
        # 由网关生成，避免调用者伪造或复用日志关联标识。
        state['request_id'] = uuid4().hex
        status = None
        category = None

        async def send_response(message: Message):
            nonlocal status
            if message['type'] == 'http.response.start':
                status = message['status']
                headers = MutableHeaders(scope=message)
                headers['cache-control'] = 'no-store'
                headers['x-request-id'] = state['request_id']
            await send(message)

        try:
            # 保持原生 receive，Demucs 依赖它及时感知断连。
            await self.app(scope, receive, send_response)
        except asyncio.CancelledError:
            category = 'cancelled'
            status = status or 499
            raise
        except ClientDisconnect:
            category = 'cancelled'
            if status is None:
                await error_response(499, '客户端已断开连接')(scope, receive, send_response)
        except Exception:
            if status is not None:
                # 文件可能只发送了一部分，不能再写错误 JSON 或回显带签名的媒体链接。
                category = 'stream_error'
                raise RuntimeError('网关响应传输中断') from None
            await error_response(500, '网关内部错误，请稍后重试')(scope, receive, send_response)
        finally:
            status = status or 500
            category = category or state.get('error_category') or CATEGORIES.get(
                status, 'success' if status < 400 else 'http_error',
            )
            log_request(scope, status, category, started)
