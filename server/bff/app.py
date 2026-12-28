import asyncio
from collections.abc import Awaitable
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from .bilibili import resolve_video
from .bilibili_account import router as account_router
from .bilibili_file import router as file_router
from .bilibili_sessions import BiliSessions
from .config import Settings
from .kugou import GatewayError, Kugou, UpstreamError
from .session import Session
from .separation import router as separation_router

# 保证多步操作也能在播放器的 10 秒截止前返回。
REQUEST_BUDGET = 9


class ErrorResponse(BaseModel):
    message: str


router = APIRouter(prefix='/api', responses={
    '4XX': {'model': ErrorResponse, 'description': '参数错误、需要登录或资源不存在'},
    502: {'model': ErrorResponse, 'description': '上游不可用或返回异常数据'},
})


async def gateway(request: Request) -> Kugou:
    return request.app.state.gateway


Positive = Annotated[int, Query(ge=1)]
Duration = Annotated[int, Query(ge=0)]
Provider = Annotated[Kugou, Depends(gateway)]
AlbumAudioId = Annotated[str, Query(alias='albumAudioId')]


async def fetch(action: Awaitable[dict], error: str) -> dict:
    try:
        async with asyncio.timeout(REQUEST_BUDGET):
            return await action
    except (UpstreamError, TimeoutError):
        raise GatewayError(502, error) from None


def keyword(q: str) -> str:
    value = q.strip()
    if not value:
        raise GatewayError(400, '缺少搜索关键词')
    return value


@router.get('/health')
async def health(provider: Provider):
    return {
        'ok': await provider.healthy(), 'provider': 'kugou',
        'loggedIn': provider.session.logged_in, 'cookieNames': list(provider.session.cookies),
    }


@router.get('/video/bilibili')
async def bilibili(request: Request, link: str = ''):
    return await fetch(
        resolve_video(request.app.state.video_client, link), 'B 站视频信息暂时不可用，请稍后重试',
    )


@router.get('/search')
async def search(provider: Provider, q: str = '', limit: Positive = 50, page: Positive = 1):
    return await fetch(provider.search(keyword(q), limit, page), '搜索失败：上游不可用')


@router.get('/search/artist')
async def search_artists(provider: Provider, q: str = ''):
    return await fetch(provider.search_artists(keyword(q)), '歌手搜索失败：上游不可用')


@router.get('/artist/{artist_id}/songs')
async def artist_songs(artist_id: str, provider: Provider, page: Positive = 1, limit: Positive = 50):
    return await fetch(provider.artist_songs(artist_id, page, limit), '歌手歌曲获取失败：上游不可用')


@router.get('/track/{track_id}/url')
async def stream(track_id: str, provider: Provider, album_audio_id: AlbumAudioId = '', quality: str = '128'):
    return await fetch(provider.stream(track_id, album_audio_id, quality or '128'), '取流失败：上游不可用')


@router.get('/track/{track_id}/lyric')
async def lyric(
    track_id: str, provider: Provider, album_audio_id: AlbumAudioId = '0',
    duration: Duration = 0, keyword: str = '',
):
    return await fetch(
        provider.lyric(track_id, album_audio_id or '0', duration, keyword), '歌词获取失败：上游不可用',
    )


@router.get('/login/qr')
async def qr(provider: Provider):
    return await fetch(provider.qr(), '登录服务不可用')


@router.get('/login/qr/status')
async def qr_status(provider: Provider, key: str = ''):
    if not key.strip():
        raise GatewayError(400, '缺少二维码标识')
    return await fetch(provider.qr_status(key.strip()), '登录状态查询失败：上游不可用')


@router.post('/logout')
async def logout(provider: Provider):
    provider.session.logout()
    return {'ok': True}


async def no_store(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith('/api/'):
        response.headers['cache-control'] = 'no-store'
    return response


async def gateway_error(_request: Request, error: GatewayError):
    return JSONResponse({'message': error.message}, status_code=error.status)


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


async def invalid_request(_request: Request, error: RequestValidationError):
    # 只返回预定义提示，避免把原始请求体、链接或凭据带入错误响应。
    first = error.errors()[0]
    if first['type'] == 'json_invalid':
        message = '请求体不是有效的 JSON'
    else:
        messages = MISSING_FIELDS if first['type'] == 'missing' else PARAMETER_ERRORS
        message = messages.get(tuple(first['loc']), '请求参数无效')
    return JSONResponse({'message': message}, status_code=400)


async def http_error(_request: Request, error: StarletteHTTPException):
    if error.status_code in (404, 405):
        return JSONResponse({'message': 'not found'}, status_code=404)
    return JSONResponse({'message': error.detail}, status_code=error.status_code, headers=error.headers)


def create_app(settings: Settings | None = None, *, transport: httpx.AsyncBaseTransport | None = None):
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with httpx.AsyncClient(timeout=8, transport=transport, trust_env=False) as client:
            app.state.gateway = Kugou(client, settings.upstream, Session(settings.session_file, settings.cookie))
            async with httpx.AsyncClient(timeout=6, transport=transport, trust_env=False) as video_client:
                app.state.video_client = video_client
                app.state.bili_accounts = BiliSessions(settings.bili_session_dir)
                app.state.bili_login_transport = transport
                yield

    app = FastAPI(
        title='Siren Music 音源网关', lifespan=lifespan, redirect_slashes=False,
        docs_url='/api/docs', openapi_url='/api/openapi.json', redoc_url=None,
    )
    app.state.separation_lock = asyncio.Lock()
    app.include_router(separation_router)
    app.include_router(router)
    app.include_router(account_router)
    app.include_router(file_router)
    app.add_exception_handler(RequestValidationError, invalid_request)
    app.add_exception_handler(GatewayError, gateway_error)
    app.add_exception_handler(StarletteHTTPException, http_error)
    app.middleware('http')(no_store)
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r'http://(?:localhost|127\.0\.0\.1)(?::\d{1,5})?',
        allow_methods=['GET', 'POST'],
        allow_headers=['content-type'],
    )
    return app
