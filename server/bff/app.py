import asyncio
from collections.abc import Awaitable
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, FastAPI, Path, Query, Request
from fastapi.exceptions import RequestValidationError, ResponseValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.datastructures import MutableHeaders
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from . import api_docs as docs, schemas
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

router = APIRouter(prefix='/api')


async def gateway(request: Request) -> Kugou:
    return request.app.state.gateway


Provider = Annotated[Kugou, Depends(gateway)]
TrackId = Annotated[str, Path(description='搜索或歌手歌曲列表返回的曲目 id')]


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


@router.get('/health', tags=[docs.ACCOUNT], summary='检查酷狗服务与登录状态',
            response_model=schemas.HealthResponse, response_description='上游可用性与网关登录状态')
async def health(provider: Provider):
    """最多等待 2 秒。上游不可用时仍返回 HTTP 200，ok 为 false。"""
    return {
        'ok': await provider.healthy(), 'provider': 'kugou',
        'loggedIn': provider.session.logged_in, 'cookieNames': list(provider.session.cookies),
    }


@router.get('/video/bilibili', tags=[docs.VIDEO], summary='解析 B 站投稿与分 P 信息',
            response_model=schemas.VideoInfo, response_model_exclude_none=True,
            response_description='所选分 P 的元数据',
            responses=docs.errors({400: '链接或分 P 参数无效', 404: '视频或分 P 不存在', 502: '视频信息服务异常'}))
async def bilibili(request: Request, params: Annotated[schemas.VideoQuery, Query()]):
    """解析公开投稿信息。投稿尺寸不代表可下载画质，实际尺寸以文件接口响应头为准。"""
    return await fetch(
        resolve_video(request.app.state.video_client, params.link), 'B 站视频信息暂时不可用，请稍后重试',
    )


@router.get('/search', tags=[docs.MUSIC], summary='分页搜索酷狗歌曲',
            response_model=schemas.SearchResponse, response_model_exclude_none=True,
            response_description='曲目列表和匹配总数',
            responses=docs.errors({400: '关键词为空或分页参数错误', 502: '搜索服务异常'}))
async def search(provider: Provider, params: Annotated[schemas.SearchQuery, Query()]):
    """按关键词搜索。没有匹配时返回空列表，曲目时长的单位为秒。"""
    return await fetch(provider.search(keyword(params.q), params.limit, params.page), '搜索失败：上游不可用')


@router.get('/search/artist', tags=[docs.MUSIC], summary='搜索酷狗歌手',
            response_model=schemas.ArtistsResponse, response_model_exclude_none=True,
            response_description='歌手列表',
            responses=docs.errors({400: '关键词为空', 502: '歌手搜索服务异常'}))
async def search_artists(provider: Provider, params: Annotated[schemas.KeywordQuery, Query()]):
    """查询第一页歌手，使用返回的 id 获取歌手歌曲。"""
    return await fetch(provider.search_artists(keyword(params.q)), '歌手搜索失败：上游不可用')


@router.get('/artist/{artist_id}/songs', tags=[docs.MUSIC], summary='分页获取歌手歌曲',
            response_model=schemas.TrackList, response_model_exclude_none=True,
            response_description='歌手的本页曲目',
            responses=docs.errors({400: '分页参数错误', 502: '获取歌手歌曲失败'}))
async def artist_songs(artist_id: Annotated[str, Path(description='歌手搜索返回的 id')],
                       provider: Provider, params: Annotated[schemas.PageQuery, Query()]):
    """按歌手标识分页查询，响应中的 tracks 为本页曲目，不包含总数。"""
    return await fetch(provider.artist_songs(artist_id, params.page, params.limit), '歌手歌曲获取失败：上游不可用')


@router.get('/track/{track_id}/url', tags=[docs.MUSIC], summary='获取酷狗播放地址',
            response_model=schemas.StreamResponse, response_description='当前可用的播放地址',
            responses=docs.errors({401: '账号需要登录验证', 502: '上游异常、播放权益受限或无可用地址'}))
async def stream(track_id: TrackId, provider: Provider, params: Annotated[schemas.StreamQuery, Query()]):
    """请求音质无可用地址时尝试回退到 128。遇到账号验证时立即停止回退。"""
    return await fetch(provider.stream(track_id, params.albumAudioId, params.quality or '128'), '取流失败：上游不可用')


@router.get('/track/{track_id}/lyric', tags=[docs.MUSIC], summary='获取酷狗 LRC 歌词',
            response_model=schemas.LyricResponse, response_description='歌词正文',
            responses=docs.errors({400: '时长参数错误', 404: '没有歌词候选', 502: '歌词服务异常或正文无效'}))
async def lyric(track_id: TrackId, provider: Provider, params: Annotated[schemas.LyricQuery, Query()]):
    """先查询候选再下载正文。请求时长使用毫秒，按曲目和专辑音频标识缓存 30 分钟。"""
    return await fetch(
        provider.lyric(track_id, params.albumAudioId or '0', params.duration, params.keyword), '歌词获取失败：上游不可用',
    )


@router.get('/login/qr', tags=[docs.ACCOUNT], summary='生成酷狗登录二维码',
            response_model=schemas.QrResponse, response_description='二维码和轮询标识',
            responses=docs.errors({502: '无法生成酷狗二维码'}))
async def qr(provider: Provider):
    """展示 image 供手机扫码，将同一次返回的 key 用于轮询。"""
    return await fetch(provider.qr(), '登录服务不可用')


@router.get('/login/qr/status', tags=[docs.ACCOUNT], summary='查询酷狗扫码状态',
            response_model=schemas.QrStatusResponse, response_description='本次扫码进度与网关登录状态',
            responses=docs.errors({400: '缺少二维码标识', 502: '登录状态查询失败'}))
async def qr_status(provider: Provider, params: Annotated[schemas.QrStatusQuery, Query()]):
    """扫码状态与当前登录态独立。确认后会话由本地网关保存。"""
    key = params.key.strip()
    if not key:
        raise GatewayError(400, '缺少二维码标识')
    return await fetch(provider.qr_status(key), '登录状态查询失败：上游不可用')


@router.post('/logout', tags=[docs.ACCOUNT], summary='退出酷狗登录',
             response_model=schemas.LogoutResponse, response_description='酷狗登出结果')
async def logout(provider: Provider):
    """清除本机网关共享的酷狗登录标识，保留当前浏览器的 B 站登录。"""
    provider.session.logout()
    return {'ok': True}


class NoStoreMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope['type'] != 'http' or not scope['path'].startswith('/api/'):
            return await self.app(scope, receive, send)

        async def send_no_store(message: Message):
            if message['type'] == 'http.response.start':
                MutableHeaders(scope=message)['cache-control'] = 'no-store'
            await send(message)

        # 原样传递 receive，避免 BaseHTTPMiddleware 阻碍分离任务轮询断连事件。
        await self.app(scope, receive, send_no_store)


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


async def invalid_response(_request: Request, _error: ResponseValidationError):
    # 上游异常字段可能包含凭据，不返回响应校验详情。
    return JSONResponse({'message': '上游返回的数据格式异常'}, status_code=502)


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
        title='Siren Music 音源网关', description=docs.DESCRIPTION, openapi_tags=docs.TAGS,
        lifespan=lifespan, redirect_slashes=False,
        docs_url='/api/docs', openapi_url='/api/openapi.json', redoc_url=None,
    )
    app.state.separation_lock = asyncio.Lock()
    app.include_router(separation_router)
    app.include_router(router)
    app.include_router(account_router)
    app.include_router(file_router)
    app.add_exception_handler(RequestValidationError, invalid_request)
    app.add_exception_handler(ResponseValidationError, invalid_response)
    app.add_exception_handler(GatewayError, gateway_error)
    app.add_exception_handler(StarletteHTTPException, http_error)
    app.add_middleware(NoStoreMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r'http://(?:localhost|127\.0\.0\.1)(?::\d{1,5})?',
        allow_methods=['GET', 'POST'],
        allow_headers=['content-type'],
    )
    return app
