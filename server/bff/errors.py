from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError, ResponseValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .schemas import ErrorResponse


class UpstreamError(Exception):
    pass


class GatewayError(Exception):
    """message 只接受网关定义的公开文案，不传入上游原文或异常详情。"""

    def __init__(self, status: int, message: str, *, timeout: bool = False):
        self.status = status
        self.message = message
        self.timeout = timeout


def error_response(status: int, message: str) -> JSONResponse:
    return JSONResponse(ErrorResponse(message=message).model_dump(), status_code=status)


async def gateway_error(request: Request, error: GatewayError):
    if error.timeout:
        request.state.error_category = 'timeout'
    return error_response(error.status, error.message)


PARAMETER_ERRORS = {
    ('query', 'page'): '页码须为正整数',
    ('query', 'limit'): '每页数量须为正整数',
    ('query', 'duration'): '时长须为非负整数（毫秒）',
    ('query', 'remember'): '保持登录参数 remember 须为布尔值',
    ('body',): '请求体须为 JSON 对象',
    ('body', 'id'): '视频编号 id 须为字符串',
    ('body', 'cid'): '分 P 编号 cid 须为字符串',
    ('body', 'quality'): '画质参数 quality 须为整数',
}
MISSING_FIELDS = {
    ('body',): '请提供 JSON 请求体',
    ('body', 'id'): '缺少视频编号 id',
    ('body', 'cid'): '缺少分 P 编号 cid',
}


async def invalid_response(request: Request, _error: ResponseValidationError):
    request.state.error_category = 'invalid_response'
    return error_response(502, '上游返回的数据格式异常')


async def invalid_request(request: Request, error: RequestValidationError):
    request.state.error_category = 'validation'
    # 只返回预定义提示，避免把原始请求体、链接或凭据带入错误响应。
    first = error.errors()[0]
    if first['type'] == 'json_invalid':
        message = '请求体不是有效的 JSON'
    else:
        messages = MISSING_FIELDS if first['type'] == 'missing' else PARAMETER_ERRORS
        message = messages.get(tuple(first['loc']), '请求参数无效')
    return error_response(400, message)


async def http_error(_request: Request, error: StarletteHTTPException):
    if error.status_code in (404, 405):
        return error_response(404, 'not found')
    # 框架异常的 detail 可能包含解析失败的原始输入。
    message = '请求处理失败' if error.status_code < 500 else '服务暂时不可用'
    return error_response(error.status_code, message)


def install_error_handlers(app: FastAPI):
    app.add_exception_handler(RequestValidationError, invalid_request)
    app.add_exception_handler(ResponseValidationError, invalid_response)
    app.add_exception_handler(GatewayError, gateway_error)
    app.add_exception_handler(StarletteHTTPException, http_error)
