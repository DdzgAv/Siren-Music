import asyncio
import re
from urllib.parse import parse_qs, urlsplit

import httpx

from .errors import GatewayError, UpstreamError


VIDEO_ID = r'(?:BV[0-9A-Za-z]{10}|av[1-9][0-9]{0,18})'
VIDEO_HOSTS = {'bilibili.com', 'www.bilibili.com', 'm.bilibili.com'}
HEADERS = {
    'User-Agent': 'WebMusicPlayer/0.1',
    'Accept': 'application/json',
    'Referer': 'https://www.bilibili.com/',
}


def split_link(value):
    value = value.strip()
    if not value or len(value) > 2048:
        raise GatewayError(400, '请填写有效的 B 站视频链接')
    if re.fullmatch(VIDEO_ID, value):
        value = 'https://www.bilibili.com/video/' + value
    if '://' not in value:
        value = 'https://' + value
    try:
        link = urlsplit(value)
    except ValueError:
        raise GatewayError(400, 'B 站链接格式不正确') from None
    if link.scheme not in ('https', 'http') or link.netloc.lower() not in VIDEO_HOSTS | {'b23.tv'}:
        raise GatewayError(400, '仅支持 bilibili.com 视频链接或 b23.tv 短链')
    return link


def poster_url(url):
    if isinstance(url, str) and re.fullmatch(r'https?://i[0-9]+\.hdslb\.com/bfs/[^\s]+', url):
        return url.replace('http://', 'https://', 1)
    return ''


async def video_metadata(client: httpx.AsyncClient, params):
    # 投稿详情同时提供封面和分 P 信息。详情暂不可用时仍允许通过分 P 列表插入视频。
    request = httpx.Request('GET', 'https://api.bilibili.com/x/web-interface/view',
                            params=params, headers=HEADERS)
    try:
        async with asyncio.timeout(3):
            response = await client.send(request, follow_redirects=False)
            body = response.raise_for_status().json()
        if isinstance(body, dict):
            if body.get('code') in (-404, 62002, 62004):
                raise GatewayError(404, '视频不存在或不可公开访问')
            data = body.get('data')
            if body.get('code') == 0 and isinstance(data, dict) and data.get('pages'):
                return data
    except (httpx.HTTPError, TimeoutError, ValueError):
        pass

    request = httpx.Request('GET', 'https://api.bilibili.com/x/player/pagelist',
                            params=params, headers=HEADERS)
    response = await client.send(request, follow_redirects=False)
    body = response.raise_for_status().json()
    if not isinstance(body, dict):
        raise UpstreamError
    if body.get('code') in (-404, 62002, 62004):
        raise GatewayError(404, '视频不存在或不可公开访问')
    if body.get('code') != 0:
        raise UpstreamError
    return {'pages': body.get('data')}


async def resolve_video(client: httpx.AsyncClient, value: str):
    link = split_link(value)
    try:
        # 短链只读取一次跳转。后续请求始终发往固定的元数据接口。
        if link.netloc.lower() == 'b23.tv':
            if not re.fullmatch(r'/[A-Za-z0-9_-]{3,64}/?', link.path):
                raise GatewayError(400, 'B 站短链格式不正确')
            response = await client.send(
                httpx.Request('GET', 'https://b23.tv' + link.path, headers=HEADERS),
                follow_redirects=False,
            )
            if not response.has_redirect_location:
                raise GatewayError(400, '无法展开短链，请粘贴完整视频链接')
            link = split_link(response.headers['location'])
        match = re.fullmatch(r'/video/(' + VIDEO_ID + ')/?', link.path)
        if not match or link.netloc.lower() not in VIDEO_HOSTS:
            raise GatewayError(400, '请输入含 BV 号或 av 号的视频链接')
        video_id = match[1]
        page = parse_qs(link.query, keep_blank_values=True).get('p', ['1'])[0]
        if not re.fullmatch('[1-9][0-9]{0,3}', page):
            raise GatewayError(400, '视频分 P 参数无效')
        params = {'bvid': video_id} if video_id.startswith('BV') else {'aid': video_id[2:]}
        data = await video_metadata(client, params)
        pages = data.get('pages')
        if not isinstance(pages, list):
            raise UpstreamError
        part = next((item for item in pages if isinstance(item, dict)
                     and str(item.get('page')) == page), None)
        if not part:
            raise GatewayError(404, '找不到该视频分 P，请检查链接')
        cid, duration = int(part['cid']), int(part['duration'])
        if cid <= 0 or duration <= 0:
            raise UpstreamError
        size = part.get('dimension') or {}
        owner = data.get('owner')
        author = owner.get('name') if isinstance(owner, dict) else None
        return {
            'id': video_id, 'cid': str(cid), 'page': int(page), 'duration': duration,
            'title': str(part.get('part') or data.get('title') or video_id),
            **({'author': author} if isinstance(author, str) and author else {}),
            'poster': poster_url(data.get('pic')) or poster_url(part.get('first_frame')),
            'width': int(size.get('width') or 0), 'height': int(size.get('height') or 0),
        }
    except httpx.TimeoutException:
        raise
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, OverflowError):
        raise UpstreamError from None
