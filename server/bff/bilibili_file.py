import re
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from . import api_docs as docs
from .bilibili import HEADERS, VIDEO_ID
from .bilibili_account import PREFIX, current, forget, require_local
from .errors import GatewayError
from .schemas import VideoPart

router = APIRouter(prefix=PREFIX)
PLAY_URL = 'https://api.bilibili.com/x/player/wbi/playurl'


VIDEO_HEADERS = {
    'Content-Length': {'description': '文件字节数', 'schema': {'type': 'integer'}},
    'X-Video-Width': {'description': '实际宽度（像素）', 'schema': {'type': 'integer'}},
    'X-Video-Height': {'description': '实际高度（像素）', 'schema': {'type': 'integer'}},
    'X-Video-Quality': {'description': '实际选中的画质编号', 'schema': {'type': 'integer'}},
    'X-Video-Options': {'description': '可用画质编号，按降序以逗号分隔', 'schema': {'type': 'string'}},
}


def select_track(data, requested):
    # 只选择普通 H.264 纯画面轨。清晰度以实际获准的轨道为准。
    dash = data.get('dash')
    videos = dash.get('video') if isinstance(dash, dict) else None
    candidates = []
    for track in videos if isinstance(videos, list) else []:
        if not isinstance(track, dict) or track.get('id') not in (16, 32, 64, 80):
            continue
        codec = str(track.get('codecs', ''))
        if not codec.startswith('avc1') or track.get('drm') or track.get('content_protection'):
            continue
        if track.get('mimeType', track.get('mime_type')) != 'video/mp4':
            continue
        width, height = int(track['width']), int(track['height'])
        if width <= 0 or height <= 0:
            continue
        url = track.get('baseUrl') or track.get('base_url') or ''
        parts = urlsplit(url)
        if parts.scheme != 'https' or not re.fullmatch(r'[a-zA-Z0-9.-]+\.bilivideo\.com', parts.netloc):
            continue
        candidates.append((track['id'], width, height, url))
    if not candidates:
        raise GatewayError(403, '没有可用的 MP4 视频轨，请登录或选择本地视频')
    options = sorted({track[0] for track in candidates}, reverse=True)
    if requested is not None and requested not in options:
        raise GatewayError(409, '该画质暂不可用，请重新解析')
    return max(track for track in candidates if requested is None or track[0] == requested), options


async def open_video(request: Request, part: VideoPart):
    if not re.fullmatch(VIDEO_ID, part.id) or not re.fullmatch('[1-9][0-9]{0,18}', part.cid):
        raise GatewayError(400, '视频编号无效')
    client = request.app.state.video_client
    login = current(request)
    headers = dict(HEADERS)
    if login and login.session:
        headers['Cookie'] = 'SESSDATA=' + login.session
    params = {'cid': part.cid, 'qn': 80, 'fnval': 16, 'fnver': 0}
    if part.id.startswith('BV'):
        params['bvid'] = part.id
    else:
        params['avid'] = part.id[2:]
    response = await client.send(httpx.Request('GET', PLAY_URL, params=params, headers=headers),
                                 follow_redirects=False)
    body = response.raise_for_status().json()
    if body.get('code') == -101 and login:
        forget(request)
        raise GatewayError(401, 'B 站登录已过期')
    if body.get('code') != 0 or not isinstance(body.get('data'), dict):
        raise GatewayError(403, 'B 站未提供此视频的播放权限')
    (quality, width, height, url), options = select_track(body['data'], part.quality)
    # 不接受前端传入媒体地址，不向 CDN 转发登录凭据或跟随重定向。
    download = httpx.Request('GET', url, headers={**HEADERS, 'Accept': 'video/mp4',
                                                 'Accept-Encoding': 'identity', 'Range': 'bytes=0-'})
    media = await client.send(download, stream=True, follow_redirects=False)
    length = media.headers.get('content-length', '')
    size = int(length) if length.isdigit() and len(length) <= 16 else 0
    complete = media.status_code == 200 or (
        media.status_code == 206 and media.headers.get('content-range') == f'bytes 0-{size - 1}/{size}'
    )
    mime = media.headers.get('content-type', '').split(';')[0]
    if not complete or size <= 0 or mime not in ('video/mp4', 'application/octet-stream'):
        await media.aclose()
        raise GatewayError(502, '获取视频文件失败，请重新解析')
    if size > 512 * 1024 * 1024:
        await media.aclose()
        raise GatewayError(413, '视频超过 512 MB，请使用本地视频')

    async def chunks():
        try:
            async for chunk in media.aiter_bytes():
                yield chunk
        finally:
            await media.aclose()

    return StreamingResponse(chunks(), media_type='video/mp4', headers={
        'Content-Length': length, 'X-Video-Width': str(width), 'X-Video-Height': str(height),
        'X-Video-Options': ','.join(map(str, options)), 'X-Video-Quality': str(quality),
        'X-Content-Type-Options': 'nosniff',
    })


@router.post(
    '/file', tags=[docs.VIDEO], summary='获取授权的 B 站纯画面视频',
    response_class=StreamingResponse, openapi_extra=docs.VIDEO_POST,
    responses={
        200: {'description': '无音轨的 H.264 MP4 文件', 'content': {'video/mp4': docs.BINARY},
              'headers': VIDEO_HEADERS},
        **docs.errors({
            400: '请求体或视频编号无效', 401: 'B 站登录已过期', 403: '缺少播放器标记或无可用视频轨',
            409: '指定画质不可用', 413: '视频超过 512 MiB', 502: '文件获取失败', 503: '本机会话读写失败',
        }),
    },
)
async def video_file(request: Request, part: VideoPart):
    """按账号权限选择常规画质，最高 1080P。请求体使用解析所得标识，不接受媒体地址。"""
    require_local(request)
    try:
        return await open_video(request, part)
    except httpx.TimeoutException:
        raise GatewayError(502, 'B 站视频下载失败，请重新解析', timeout=True) from None
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, OverflowError):
        raise GatewayError(502, 'B 站视频下载失败，请重新解析') from None
