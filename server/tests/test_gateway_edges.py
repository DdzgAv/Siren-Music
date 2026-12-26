import asyncio
from contextlib import asynccontextmanager

import httpx
import pytest

from bff import app as routes
from bff.app import create_app
from bff.config import Settings

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return 'asyncio'


@asynccontextmanager
async def gateway(tmp_path, handler):
    app = create_app(Settings(upstream='http://stub.test', session_file=tmp_path / 'test.json'),
                     transport=httpx.MockTransport(handler))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://local') as client:
            yield client


@pytest.mark.parametrize('path,payload', [
    ('/search?q=q', {'status': 0, 'data': {'lists': []}}),
    ('/search?q=q', {'error_code': 5, 'data': {'lists': []}}),
    ('/search?q=q', {'data': {'lists': None}}),
    ('/search/artist?q=q', {'data': {}}),
    ('/artist/1/songs', {'data': {}}),
    ('/track/a/lyric', {'status': 0, 'candidates': []}),
    ('/track/a/lyric', {'candidates': [{}]}),
    ('/login/qr/status?key=test', {'data': {}}),
])
async def test_business_errors_and_invalid_payloads(tmp_path, path, payload):
    async with gateway(tmp_path, lambda _: httpx.Response(200, json=payload)) as client:
        result = await client.get('/api' + path)
        assert result.status_code == 502
        assert set(result.json()) == {'message'}


async def test_empty_search_is_valid(tmp_path):
    body = {'status': 1, 'error_code': 0, 'data': {'lists': [], 'total': 0}}
    async with gateway(tmp_path, lambda _: httpx.Response(200, json=body)) as client:
        result = await client.get('/api/search?q=q')
        assert result.status_code == 200
        assert result.json() == {'tracks': [], 'total': 0}


@pytest.mark.parametrize('bad', [None, '', '   ', {'invalid': 'object'}])
async def test_invalid_lyrics_can_retry_and_cache_by_album(tmp_path, bad):
    downloads = 0

    def respond(request):
        nonlocal downloads
        if request.url.path == '/search/lyric':
            return httpx.Response(200, json={'candidates': [{'id': 1, 'accesskey': 'test'}]})
        downloads += 1
        return httpx.Response(200, json={'decodeContent': bad if downloads == 1 else f'test-{downloads}'})

    async with gateway(tmp_path, respond) as client:
        path = '/api/track/song/lyric?albumAudioId='
        assert (await client.get(path + '1')).status_code == 502
        for _ in range(2):
            assert (await client.get(path + '1')).json() == {'lyric': 'test-2'}
        assert (await client.get(path + '2')).json() == {'lyric': 'test-3'}


async def test_missing_first_candidate_and_url(tmp_path):
    def respond(request):
        if request.url.path == '/search/lyric':
            return httpx.Response(200, json={'candidates': [{}, {'id': 1, 'accesskey': 'test'}]})
        if request.url.path == '/lyric':
            return httpx.Response(200, json={'decodeContent': 'test'})
        return httpx.Response(200, json={'data': [{}, {'url': [' ', 'https://test.invalid/audio']}]})

    async with gateway(tmp_path, respond) as client:
        assert (await client.get('/api/track/song/lyric')).json() == {'lyric': 'test'}
        assert (await client.get('/api/track/song/url')).json() == {'url': 'https://test.invalid/audio'}


async def test_health_does_not_report_missing_upstream_as_available(tmp_path):
    async with gateway(tmp_path, lambda _: httpx.Response(404)) as client:
        assert (await client.get('/api/health')).json()['ok'] is False


async def test_string_login_error_code(tmp_path):
    async with gateway(tmp_path, lambda _: httpx.Response(200, json={'errcode': '20028'})) as client:
        assert (await client.get('/api/track/song/url')).status_code == 401


async def test_no_empty_qr_image(tmp_path):
    def respond(request):
        data = {'qrcode': 'test'} if request.url.path.endswith('/key') else {}
        return httpx.Response(200, json={'data': data})

    async with gateway(tmp_path, respond) as client:
        assert (await client.get('/api/login/qr')).status_code == 502


async def test_total_timeout(tmp_path, monkeypatch):
    monkeypatch.setattr(routes, 'REQUEST_BUDGET', 0.05, raising=False)

    async def slow(_request):
        await asyncio.sleep(0.035)
        return httpx.Response(200, json={'data': []})

    async with gateway(tmp_path, slow) as client:
        result = await client.get('/api/track/song/url?quality=320')
        assert (result.status_code, result.json()) == (502, {'message': '取流失败：上游不可用'})


@pytest.mark.parametrize('path', [
    '/search?q=q&page=0', '/search?q=q&limit=-1', '/artist/1/songs?page=abc',
    '/track/song/lyric?duration=-5', '/login/qr/status?key=%20',
])
async def test_invalid_input_not_sent_upstream(tmp_path, path):
    forwarded = []

    def reject(request):
        forwarded.append(request.url.path)
        return httpx.Response(500)

    async with gateway(tmp_path, reject) as client:
        result = await client.get('/api' + path)
        assert not forwarded
        assert result.status_code == 400
        assert set(result.json()) == {'message'}


async def test_lyric_cache_expiry_and_lru(tmp_path, monkeypatch):
    from bff import kugou

    monkeypatch.setattr(kugou, 'LYRIC_CAPACITY', 2)
    downloads = 0

    def respond(request):
        nonlocal downloads
        if request.url.path == '/search/lyric':
            return httpx.Response(200, json={'candidates': [{'id': 1, 'accesskey': 'test'}]})
        downloads += 1
        return httpx.Response(200, json={'decodeContent': f'row-{downloads}'})

    async with gateway(tmp_path, respond) as client:
        for song in ('a', 'b', 'a', 'c', 'a', 'b'):
            assert (await client.get(f'/api/track/{song}/lyric')).status_code == 200
        assert downloads == 4
        monkeypatch.setattr(kugou, 'LYRIC_TTL', 0)
        for _ in range(2):
            assert (await client.get('/api/track/d/lyric')).status_code == 200
        assert downloads == 6


async def test_error_contract_documented(tmp_path):
    async with gateway(tmp_path, lambda _: httpx.Response(200)) as client:
        schema = (await client.get('/api/openapi.json')).json()
        statuses = schema['paths']['/api/search']['get']['responses']
        assert {'4XX', '502'} <= statuses.keys()
        assert '422' not in statuses
        assert schema['components']['schemas']['ErrorResponse']['required'] == ['message']


async def test_lyric_success_code_is_scoped_to_lyrics(tmp_path):
    def respond(request):
        if request.url.path == '/search/lyric':
            return httpx.Response(200, json={
                'status': 200, 'errcode': 200, 'info': 'OK',
                'candidates': [{'id': 1, 'accesskey': 'test'}],
            })
        if request.url.path == '/lyric':
            return httpx.Response(200, json={
                'status': '200', 'errcode': '200', 'decodeContent': '[00:00]test',
            })
        return httpx.Response(200, json={'status': 200, 'errcode': 200, 'data': {'lists': []}})

    async with gateway(tmp_path, respond) as client:
        assert (await client.get('/api/track/test/lyric')).json() == {'lyric': '[00:00]test'}
        assert (await client.get('/api/search?q=test')).status_code == 502
