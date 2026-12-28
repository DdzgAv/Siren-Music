import json
import stat
from contextlib import asynccontextmanager

import httpx
import pytest

from bff.app import create_app
from bff.config import Settings

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return 'asyncio'


@asynccontextmanager
async def client_for(app):
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url='http://bff.test') as client:
            yield client


def stub(request):
    path, params = request.url.path, request.url.params
    assert not {'cookie', 'key', 'accesskey'}.intersection(params)
    if path.startswith('/login/qr/') or request.method == 'POST':
        assert request.headers['x-apicache-bypass'] == '1'
    if request.method == 'POST':
        assert request.headers['content-type'] == 'application/json'
        assert 'cookie' not in request.headers
        body = json.loads(request.content)
        assert all(value not in str(request.url) for value in body.values())
    if path == '/':
        assert 'cookie' not in request.headers
        return httpx.Response(200, text='KuGouMusicApi')
    if path == '/search' and params.get('type') == 'author':
        return httpx.Response(200, json={'data': {'lists': [
            {'AuthorId': 7, 'AuthorName': '歌手', 'AudioCount': '8'},
        ]}})
    if path == '/search':
        assert request.method == 'GET' and not request.content
        assert params['keywords'] == '歌曲'
        assert params['limit'] == params['pagesize'] == '25'
        assert params['page'] == '2'
        assert 'cookie' not in request.headers
        return httpx.Response(200, json={'data': {'lists': [
            {'FileHash': 'song1', 'SongName': '歌曲', 'Duration': '120', 'MixSongID': 9,
             'Image': 'https://cover.test/{size}/a.jpg'},
            {'SongName': '无哈希'},
        ], 'total': 101}})
    if path == '/artist/audios':
        assert params['id'] == '7'
        assert params['page'] == '1'
        return httpx.Response(200, json={'data': [{'hash_128': 'song2', 'timelength': 240750}]})
    if path == '/song/url':
        if params['hash'] == 'requires-login':
            return httpx.Response(200, json={'errcode': 20028})
        assert params['album_audio_id'] == '9'
        assert request.method == 'POST'
        assert body == {'cookie': 'token=mock-token;userid=mock-user'}
        if params['quality'] != '128':
            return httpx.Response(200, json={'data': []})
        return httpx.Response(200, json={'data': [{'url': 'https://audio.test/example.mp3'}]})
    if path == '/search/lyric':
        if params['hash'] == 'missing':
            return httpx.Response(200, json={'candidates': []})
        assert params['keywords'] == '歌曲'
        assert params['duration'] == '120000'
        return httpx.Response(200, json={'candidates': [{'id': 1, 'accesskey': 'example'}]})
    if path == '/lyric':
        assert params['decode'] == 'true'
        assert request.method == 'POST'
        assert body == {'accesskey': 'example'}
        assert params['fmt'] == 'lrc'
        return httpx.Response(200, json={'decodeContent': '[00:00.00]歌词'})
    if path == '/login/qr/key':
        return httpx.Response(200, json={'data': {'qrcode': 'qr-example'}}, headers={'set-cookie': 'device=example; Path=/'})
    if path == '/login/qr/create':
        assert request.method == 'POST'
        assert body == {'key': 'qr-example'}
        assert 'cookie' not in request.headers
        return httpx.Response(200, json={'data': {'base64': 'data:image/png;base64,example'}})
    if path == '/login/qr/check':
        assert request.method == 'POST'
        assert body == {'cookie': 'device=example', 'key': 'qr-example'}
        return httpx.Response(200, json={'data': {'status': '4'}}, headers=[
            ('set-cookie', 'token=mock-token; Path=/'), ('set-cookie', 'userid=mock-user; Path=/'),
        ])
    pytest.fail(f'Unexpected upstream path {path}')


@pytest.fixture
def gateway(tmp_path):
    calls = []

    def handler(request):
        calls.append(request.url.path)
        return stub(request)

    settings = Settings(upstream='http://upstream.test', session_file=tmp_path / 'session.json')
    app = create_app(settings, transport=httpx.MockTransport(handler))
    return app, calls, settings.session_file


async def test_search_and_artist_contract(gateway):
    app, _, _ = gateway
    async with client_for(app) as client:
        result = await client.get('/api/search', params={'q': ' 歌曲 ', 'limit': 25, 'page': 2})
        assert result.status_code == 200
        assert result.headers['cache-control'] == 'no-store'
        assert result.json() == {'tracks': [{
            'id': 'song1', 'sourceId': 'kugou', 'nativeId': 'song1', 'title': '歌曲',
            'artist': '未知艺术家', 'album': '未知专辑', 'duration': 120, 'format': 'mp3',
            'coverUrl': 'https://cover.test/480/a.jpg', 'meta': {'albumAudioId': 9},
        }], 'total': 101}
        assert (await client.get('/api/search/artist?q=歌曲')).json() == {'artists': [
            {'id': '7', 'name': '歌手', 'audioCount': 8, 'albumCount': 0},
        ]}
        assert (await client.get('/api/artist/7/songs')).json()['tracks'][0]['duration'] == 240.75
        for path in ('/api/search', '/api/search/artist'):
            result = await client.get(path, params={'q': ' '})
            assert (result.status_code, result.json()) == (400, {'message': '缺少搜索关键词'})
        assert (await client.get('/api/unknown')).json() == {'message': 'not found'}
        assert (await client.get('/api/logout')).status_code == 404


async def test_stream_fallback_and_required_login(gateway):
    app, calls, path = gateway
    path.write_text(json.dumps({'token': 'mock-token', 'userid': 'mock-user', 'device': 'other'}))
    async with client_for(app) as client:
        result = await client.get('/api/track/song1/url?albumAudioId=9&quality=320')
        assert result.json() == {'url': 'https://audio.test/example.mp3'}
        assert calls == ['/song/url', '/song/url']
        required = await client.get('/api/track/requires-login/url')
        assert required.status_code == 401
        assert required.json() == {'message': '需要登录酷狗账号（风控校验）'}


async def test_lyrics_cached_and_missing(gateway):
    app, calls, _ = gateway
    async with client_for(app) as client:
        params = {'duration': 120000, 'keyword': '歌曲'}
        for _ in range(2):
            assert (await client.get('/api/track/song1/lyric', params=params)).json() == {'lyric': '[00:00.00]歌词'}
        assert calls == ['/search/lyric', '/lyric']
        missing = await client.get('/api/track/missing/lyric')
        assert (missing.status_code, missing.json()) == (404, {'message': '没有找到歌词'})


async def test_qr_session_restarts_and_logout(gateway):
    app, calls, path = gateway
    async with client_for(app) as client:
        assert (await client.get('/api/health')).json() == {
            'ok': True, 'provider': 'kugou', 'loggedIn': False, 'cookieNames': [],
        }
        assert (await client.get('/api/login/qr')).json() == {
            'key': 'qr-example', 'image': 'data:image/png;base64,example',
        }
        assert calls == ['/', '/login/qr/key', '/login/qr/create']
        result = await client.get('/api/login/qr/status?key=qr-example')
        assert result.json() == {'status': 4, 'loggedIn': True}
        assert 'set-cookie' not in result.headers
        assert 'mock-token' not in result.text
        assert (await client.get('/api/health')).json()['ok'] is True
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    async with client_for(app) as client:
        assert (await client.get('/api/health')).json()['loggedIn'] is True
        assert (await client.post('/api/logout')).json() == {'ok': True}
    async with client_for(app) as client:
        assert (await client.get('/api/health')).json()['loggedIn'] is False


async def test_network_errors_sanitized(tmp_path):
    def offline(request):
        raise httpx.ConnectTimeout('private upstream information', request=request)

    app = create_app(Settings(session_file=tmp_path / 's.json'), transport=httpx.MockTransport(offline))
    async with client_for(app) as client:
        assert (await client.get('/api/health')).json()['ok'] is False
        error = await client.get('/api/search?q=歌曲')
        assert (error.status_code, error.json()) == (502, {'message': '搜索失败：上游不可用'})
        openapi = (await client.get('/api/openapi.json')).json()
        assert len(openapi['paths']) == 16
        assert 'post' in openapi['paths']['/api/video/bilibili/file']
        assert 'get' in openapi['paths']['/api/video/bilibili']
        failure = await client.get('/api/video/bilibili', params={'link': 'av123'})
        assert failure.status_code == 502
        assert 'private' not in failure.text
        separation = openapi['paths']['/api/karaoke/separate']['post']
        assert 'application/octet-stream' in separation['requestBody']['content']
        assert 'audio/wav' in separation['responses']['200']['content']


async def test_non_success_upstream_response(tmp_path):
    transport = httpx.MockTransport(lambda _: httpx.Response(503, json={'data': {'lists': []}}))
    app = create_app(Settings(session_file=tmp_path / 's.json'), transport=transport)
    async with client_for(app) as client:
        assert (await client.get('/api/health')).json()['ok'] is False
        assert (await client.get('/api/search?q=歌曲')).status_code == 502


async def test_authenticated_lyric_requests_keep_credentials_out_of_urls(tmp_path):
    def respond(request):
        assert request.method == 'POST'
        assert request.headers['x-apicache-bypass'] == '1'
        assert 'cookie' not in request.headers
        assert not {'cookie', 'accesskey'}.intersection(request.url.params)
        assert 'private' not in str(request.url)
        payload = json.loads(request.content)
        assert payload['cookie'] == 'token=private-token;userid=42'
        if request.url.path == '/search/lyric':
            assert set(payload) == {'cookie'}
            return httpx.Response(200, json={'candidates': [{'id': 1, 'accesskey': 'private&key=+%'}]})
        assert request.url.path == '/lyric'
        assert payload['accesskey'] == 'private&key=+%'
        return httpx.Response(200, json={'decodeContent': 'test'})

    app = create_app(Settings(session_file=tmp_path / 'session.json', cookie='token=private-token;userid=42;device=x'),
                     transport=httpx.MockTransport(respond))
    async with client_for(app) as client:
        assert (await client.get('/api/track/test/lyric')).json() == {'lyric': 'test'}


async def test_sensitive_post_failure_never_retries_with_query_credentials(tmp_path):
    calls = []

    def respond(request):
        calls.append(request.method)
        assert 'private' not in str(request.url)
        return httpx.Response(405, text='private')

    app = create_app(Settings(session_file=tmp_path / 'session.json', cookie='token=private;userid=42'),
                     transport=httpx.MockTransport(respond))
    async with client_for(app) as client:
        result = await client.get('/api/track/test/url?quality=320')
        assert (result.status_code, result.json()) == (502, {'message': '取流失败：上游不可用'})
        assert calls == ['POST']
