import asyncio
import math
import time
from collections import OrderedDict

import httpx

from .session import Session


LYRIC_CAPACITY = 256
LYRIC_TTL = 1800
PRIVATE_FIELDS = ('cookie', 'key', 'accesskey')


class UpstreamError(Exception):
    pass


class GatewayError(Exception):
    def __init__(self, status: int, message: str):
        self.status = status
        self.message = message


def as_dict(value):
    return value if isinstance(value, dict) else {}


def records(value):
    return (item for item in value if isinstance(item, dict)) if isinstance(value, list) else ()


def check_business_status(body, path):
    if body.get('status') in (0, '0') or body.get('success') is False:
        raise UpstreamError
    # 真实候选接口用 HTTP 200 包装无歌词结果，正文下载或其他接口的 404 仍是上游异常。
    if path == '/search/lyric' and str(body.get('status')) == '404':
        if (str(body.get('errcode')) == '404' and body.get('candidates') == []
                and body.get('error_code') in (None, 0, '0', '')):
            return
        raise UpstreamError
    for field in ('error_code', 'errcode'):
        # 歌词服务的成功响应同时返回 status=200 和 errcode=200。
        if (path in ('/search/lyric', '/lyric') and field == 'errcode'
                and str(body.get('status')) == '200' and str(body.get(field)) == '200'):
            continue
        if body.get(field) not in (None, 0, '0', ''):
            raise UpstreamError


def require_list(value):
    if not isinstance(value, list):
        raise UpstreamError
    return value


def number(value, fallback=0):
    try:
        result = float(value)
    except (ValueError, TypeError, OverflowError):
        return fallback
    return result if math.isfinite(result) and result else fallback


def track(hash_, title, artist, album, duration, format_, album_audio_id, image=None):
    result = {
        'id': hash_, 'sourceId': 'kugou', 'nativeId': hash_,
        'title': title or '未知歌曲', 'artist': artist or '未知艺术家',
        'album': album or '未知专辑', 'duration': duration, 'format': format_,
        'meta': {'albumAudioId': album_audio_id if album_audio_id is not None else 0},
    }
    if isinstance(image, str):
        result['coverUrl'] = image.replace('{size}', '480', 1)
    return result


def requires_verification(body):
    return (
        any(str(body.get(key)) == '20028' for key in ('errcode', 'error_code'))
        or any(isinstance(body.get(key), str) and '验证' in body[key] for key in ('error', 'message'))
    )


def requires_entitlement(body):
    reasons = body.get('fail_process')
    return isinstance(reasons, list) and ('pkg' in reasons or 'buy' in reasons)


def pick_url(body):
    data = body.get('data')
    items = data if isinstance(data, list) else [data]
    for item in [*items, body]:
        urls = as_dict(item).get('url')
        for url in urls if isinstance(urls, list) else [urls]:
            if not isinstance(url, str) or not url.strip():
                continue
            try:
                parsed = httpx.URL(url.strip())
            except httpx.InvalidURL:
                continue
            if parsed.scheme in ('http', 'https') and parsed.host:
                return url.strip()
    return None


def timestamp():
    return time.time_ns() // 1_000_000


class Kugou:
    def __init__(self, client: httpx.AsyncClient, base_url: str, session: Session):
        self.client = client
        self.base_url = base_url
        self.session = session
        self.lyrics: OrderedDict[tuple[str, str], tuple[float, str]] = OrderedDict()

    async def upstream(self, path, **params):
        def encode(value):
            return str(value).lower() if isinstance(value, bool) else str(value)

        query = {key: encode(value) for key, value in params.items() if value is not None and value != ''}
        # 上游记录完整 URL，且缓存键不含请求体。凭据只放在 JSON 中，避免复用其他会话的响应。
        private = {field: query.pop(field) for field in PRIVATE_FIELDS if field in query}
        headers = {'accept': 'application/json'}
        if private or path.startswith('/login/qr/'):
            headers['x-apicache-bypass'] = '1'
        # 直接构造请求，避免 HTTP 客户端自动附加其他接口的 Cookie。
        request = httpx.Request(
            'POST' if private else 'GET', self.base_url + path,
            params=query, json=private or None, headers=headers,
        )
        try:
            response = await self.client.send(request)
            # 取流的业务错误也可能由上游包装成 HTTP 错误，不能采用错误响应中的地址或凭据。
            is_stream = path == '/song/url'
            if not (is_stream and response.status_code in (401, 403, 502)):
                response.raise_for_status()
            body = response.json()
            if not isinstance(body, dict):
                raise UpstreamError
            if is_stream:
                if requires_verification(body):
                    raise GatewayError(401, '需要登录酷狗账号（风控校验）')
                if not response.is_success:
                    if requires_entitlement(body):
                        return {'fail_process': body['fail_process']}
                    raise UpstreamError
            else:
                check_business_status(body, path)
            self.session.absorb(response.headers.get_list('set-cookie'))
            return body
        except (httpx.HTTPError, ValueError):
            # 不向浏览器回显上游请求或响应内容。
            raise UpstreamError from None

    async def healthy(self):
        try:
            async with asyncio.timeout(2):
                request = httpx.Request('GET', self.base_url + '/')
                response = await self.client.send(request)
                return response.is_success
        except (httpx.RequestError, TimeoutError):
            return False

    async def search(self, q, limit, page):
        body = await self.upstream('/search', keywords=q, limit=limit, pagesize=limit, page=page)
        data = as_dict(body.get('data'))
        tracks = []
        for item in records(require_list(data.get('lists'))):
            hash_ = item.get('FileHash') or item.get('HQFileHash') or item.get('SQFileHash')
            if hash_:
                album_audio_id = item.get('MixSongID')
                tracks.append(track(
                    hash_, item.get('SongName'), item.get('SingerName'), item.get('AlbumName'),
                    number(item.get('Duration')), 'mp3',
                    album_audio_id if album_audio_id is not None else item.get('AlbumID'),
                    item.get('Image') or item.get('AlbumImage'),
                ))
        return {'tracks': tracks, 'total': number(data.get('total'), len(tracks))}

    async def search_artists(self, q):
        body = await self.upstream('/search', type='author', keywords=q, pagesize=12, page=1)
        artists = []
        for item in records(require_list(as_dict(body.get('data')).get('lists'))):
            if item.get('AuthorId') in (None, ''):
                continue
            artist = {
                'id': str(item['AuthorId']),
                'name': item.get('AuthorName') or '未知歌手',
                'audioCount': number(item.get('AudioCount')),
                'albumCount': number(item.get('AlbumCount')),
            }
            if item.get('Avatar'):
                artist['avatar'] = item['Avatar']
            artists.append(artist)
        return {'artists': artists}

    async def artist_songs(self, artist_id, page, limit):
        body = await self.upstream('/artist/audios', id=artist_id, page=page, pagesize=limit)
        tracks = []
        for item in records(require_list(body.get('data'))):
            hash_ = item.get('hash') or item.get('hash_128') or item.get('hash_320')
            if hash_:
                tracks.append(track(
                    hash_, item.get('audio_name') or item.get('songname'), item.get('author_name'),
                    item.get('album_name'), number(item.get('timelength')) / 1000,
                    item.get('extname') or 'mp3', item.get('album_audio_id'),
                    item.get('sizable_cover') or item.get('cover') or item.get('imgurl'),
                ))
        return {'tracks': tracks}

    async def stream(self, hash_, album_audio_id, quality):
        restricted = False
        rates = (quality, '128') if quality != '128' else ('128',)
        for rate in rates:
            body = await self.upstream(
                '/song/url', hash=hash_, album_audio_id=album_audio_id, quality=rate,
                cookie=self.session.as_query(auth_only=True),
            )
            url = pick_url(body)
            if url:
                return {'url': url}
            restricted = restricted or requires_entitlement(body)
        if restricted:
            raise GatewayError(502, '酷狗未提供播放地址，请在酷狗客户端检查该曲目的播放权益')
        raise GatewayError(502, '上游没有返回播放地址')

    async def lyric(self, hash_, album_audio_id, duration, keyword):
        key = (hash_, album_audio_id)
        cached = self.lyrics.get(key)
        if cached and cached[0] > time.monotonic():
            self.lyrics.move_to_end(key)
            return {'lyric': cached[1]}
        body = await self.upstream(
            '/search/lyric', hash=hash_, album_audio_id=album_audio_id, duration=duration,
            keywords=keyword, cookie=self.session.as_query(auth_only=True),
        )
        candidates = require_list(body.get('candidates'))
        if not candidates:
            raise GatewayError(404, '没有找到歌词')
        candidate = next((c for c in records(candidates) if c.get('id') and c.get('accesskey')), None)
        if candidate is None:
            raise UpstreamError
        downloaded = await self.upstream(
            '/lyric', id=candidate['id'], accesskey=candidate['accesskey'], fmt='lrc',
            decode=True, cookie=self.session.as_query(auth_only=True),
        )
        text = downloaded.get('decodeContent')
        if not isinstance(text, str) or not text.strip():
            raise UpstreamError
        self.lyrics[key] = (time.monotonic() + LYRIC_TTL, text)
        self.lyrics.move_to_end(key)
        if len(self.lyrics) > LYRIC_CAPACITY:
            self.lyrics.popitem(last=False)
        return {'lyric': text}

    async def qr(self):
        response = await self.upstream('/login/qr/key', type='web', timestamp=timestamp())
        data = as_dict(response.get('data'))
        key = data.get('qrcode') or data.get('unikey')
        if not isinstance(key, str) or not key.strip():
            raise GatewayError(502, '二维码 key 生成失败')
        created = await self.upstream('/login/qr/create', key=key, qrimg=1, timestamp=timestamp())
        qr_data = as_dict(created.get('data'))
        image = qr_data.get('base64') or qr_data.get('qrimg') or data.get('qrcode_img')
        if not isinstance(image, str) or not image.strip():
            raise GatewayError(502, '二维码图片生成失败')
        return {'key': key, 'image': image}

    async def qr_status(self, key):
        body = await self.upstream('/login/qr/check', key=key, cookie=self.session.as_query(), timestamp=timestamp())
        status = as_dict(body.get('data')).get('status')
        if not str(status).isascii() or not str(status).isdigit() or len(str(status)) > 3:
            raise UpstreamError
        return {'status': int(status), 'loggedIn': self.session.logged_in}
