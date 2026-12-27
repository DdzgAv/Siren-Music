from contextlib import asynccontextmanager

import httpx
import pytest

from bff.app import create_app
from bff.config import Settings

pytestmark = pytest.mark.anyio
BASE = '/api/video/bilibili'
PART = {'id': 'BV1234567890', 'cid': '42'}
CDN = 'https://media.bilivideo.com'
HEADER = {'X-WMP-Video': '1'}


@pytest.fixture
def anyio_backend():
    return 'asyncio'


@asynccontextmanager
async def gateway(tmp_path, handler):
    app = create_app(Settings(session_file=tmp_path / 's.json', cookie='other=demo',
                              bili_session_dir=tmp_path / 'bili'),
                     transport=httpx.MockTransport(handler))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url='http://test', headers=HEADER) as client:
            yield client


def track(qn, width, height, url, codec='avc1.64001F'):
    return {'id': qn, 'codecs': codec, 'width': width, 'height': height,
            'baseUrl': url, 'mimeType': 'video/mp4'}


def manifest(*tracks):
    return httpx.Response(200, json={'code': 0, 'data': {'dash': {
        'video': tracks, 'audio': [{'baseUrl': CDN + '/audio'}],
    }}})


async def test_login_session_and_best_silent_file(tmp_path):
    states = iter([86101, 86090, 0])

    def respond(request):
        if request.url.host == 'passport.bilibili.com':
            assert 'cookie' not in request.headers
            if request.url.path.endswith('/generate'):
                return httpx.Response(200, json={'code': 0, 'data': {
                    'url': 'https://account.bilibili.com/test', 'qrcode_key': 'test-key',
                }})
            assert request.url.params['qrcode_key'] == 'test-key'
            code = next(states)
            return httpx.Response(200, json={'code': 0, 'data': {'code': code}},
                                  headers={'set-cookie': 'SESSDATA=demo; Path=/'} if code == 0 else {})
        if request.url.host == 'api.bilibili.com':
            assert request.url.params['cid'] == PART['cid']
            assert request.url.params['bvid'] == PART['id']
            assert request.url.params['qn'] == '80'
            tracks = [track(32, 852, 480, CDN + '/low')]
            if 'cookie' in request.headers:
                assert request.headers['cookie'] == 'SESSDATA=demo'
                tracks.extend([track(80, 1920, 1080, CDN + '/full'),
                               track(80, 1920, 1080, CDN + '/hevc', 'hev1')])
            return manifest(*tracks)
        assert request.url.host == 'media.bilivideo.com'
        assert request.url.path in ('/full', '/low')
        assert 'cookie' not in request.headers
        assert request.headers['range'] == 'bytes=0-'
        content = request.url.path.encode()
        size = len(content)
        return httpx.Response(206, content=content, headers={
            'content-type': 'video/mp4', 'content-range': f'bytes 0-{size-1}/{size}',
        })

    async with gateway(tmp_path, respond) as client:
        qr = await client.post(BASE + '/qr')
        assert qr.json()['image'].startswith('data:image/svg+xml;base64,')
        assert 'test-key' not in qr.text and 'httponly' in qr.headers['set-cookie'].lower()
        for status in ('waiting', 'scanned', 'confirmed'):
            response = await client.post(BASE + '/poll')
            assert response.json() == {'status': status}
            assert 'set-cookie' not in response.headers
        assert (await client.get(BASE + '/session')).json()['loggedIn']
        file = await client.post(BASE + '/file', json=PART)
        assert file.content == b'/full'
        assert file.headers['x-video-height'] == '1080'
        assert file.headers['content-type'] == 'video/mp4'
        assert file.headers['x-video-options'] == '80,32'
        lower = await client.post(BASE + '/file', json={**PART, 'quality': 32})
        assert lower.content == b'/low'
        assert lower.headers['x-video-quality'] == '32'
        unavailable = await client.post(BASE + '/file', json={**PART, 'quality': 64})
        assert unavailable.status_code == 409
        assert file.headers['cache-control'] == 'no-store'
        other = await client.post(BASE + '/file', headers={'cookie': 'wmp_bili=unrelated'}, json=PART)
        assert other.content == b'/low'
        assert not (await client.post(BASE + '/logout')).json()['loggedIn']
        assert (await client.post(BASE + '/poll')).json()['status'] == 'expired'
        assert (await client.post(BASE + '/file', json=PART)).content == b'/low'


@pytest.mark.parametrize('url', ['https://other.test/video', 'http://cdn.bilivideo.com/file',
                                 'https://cdn.bilivideo.com@localhost/file'])
async def test_reject_untrusted_media_hosts(tmp_path, url):
    def respond(request):
        assert request.url.host == 'api.bilibili.com'
        return manifest(track(80, 1920, 1080, url))

    async with gateway(tmp_path, respond) as client:
        assert (await client.post(BASE + '/file', json=PART)).status_code == 403


@pytest.mark.parametrize('status,headers', [
    (206, {'content-range': 'bytes 0-2/10'}),
    (302, {'location': 'https://other.test/redirect'}),
    (200, {'content-type': 'text/html'}),
    (200, {'content-length': '9999999999'}),
])
async def test_reject_invalid_media(tmp_path, status, headers):
    def respond(request):
        if request.url.host == 'api.bilibili.com':
            return manifest(track(64, 1280, 720, CDN + '/clip'))
        assert request.url.host == 'media.bilivideo.com'
        return httpx.Response(status, content=b'abc', headers={'content-type': 'video/mp4', **headers})

    async with gateway(tmp_path, respond) as client:
        result = await client.post(BASE + '/file', json=PART)
        assert result.status_code == (413 if 'content-length' in headers else 502)


async def test_invalid_request_does_not_reach_bilibili(tmp_path):
    async with gateway(tmp_path, lambda _: pytest.fail('unexpected request')) as client:
        assert (await client.post(BASE + '/file', json={**PART, 'cid': 'invalid'})).status_code == 400
        client.headers.clear()
        assert (await client.post(BASE + '/qr')).status_code == 403
        assert (await client.post(BASE + '/file', json=PART)).status_code == 403


def login_response(request):
    if request.url.path.endswith('/generate'):
        return httpx.Response(200, json={'code': 0, 'data': {
            'url': 'https://account.bilibili.com/test', 'qrcode_key': 'test-key',
        }})
    if request.url.path.endswith('/poll'):
        return httpx.Response(200, json={'code': 0, 'data': {'code': 0}},
                              headers={'set-cookie': 'SESSDATA=demo-session; Max-Age=7200; Path=/'})
    assert request.url.host == 'api.bilibili.com'
    assert request.headers['cookie'] == 'SESSDATA=demo-session'
    return httpx.Response(200, json={'code': -101})


async def sign_in(client, remember):
    await client.post(BASE + '/qr')
    result = await client.post(BASE + '/poll', params={'remember': remember})
    assert result.json() == {'status': 'confirmed'}
    assert 'demo-session' not in result.text
    if remember:
        cookie = next(c for c in client.cookies.jar if c.name == 'wmp_bili')
        assert cookie.expires and not cookie.discard
        assert 'httponly' in result.headers['set-cookie'].lower()
        assert 'samesite=strict' in result.headers['set-cookie'].lower()
        assert 'demo-session' not in result.headers['set-cookie']
    return client.cookies.get('wmp_bili')


@pytest.mark.parametrize('logout', [True, False])
async def test_remembered_session_restores_and_revokes_across_restarts(tmp_path, logout):
    async with gateway(tmp_path, login_response) as client:
        token = await sign_in(client, True)
    record, = (tmp_path / 'bili').glob('*.session')
    assert record.stat().st_mode & 0o077 == 0
    assert token.encode() not in record.read_bytes()
    assert b'demo-session' not in record.read_bytes()
    async with gateway(tmp_path, login_response) as client:
        assert not (await client.get(BASE + '/session')).json()['loggedIn']
        client.cookies.set('wmp_bili', token, path=BASE)
        assert (await client.get(BASE + '/session')).json()['loggedIn']
        if logout:
            response = await client.post(BASE + '/logout')
            assert 'Max-Age=0' in response.headers['set-cookie']
        else:
            response = await client.post(BASE + '/file', json=PART)
            assert response.status_code == 401
        assert not record.exists()
    async with gateway(tmp_path, login_response) as client:
        client.cookies.set('wmp_bili', token, path=BASE)
        assert not (await client.get(BASE + '/session')).json()['loggedIn']


async def test_session_only_login_stays_in_memory(tmp_path):
    async with gateway(tmp_path, login_response) as client:
        token = await sign_in(client, False)
        assert all(c.discard for c in client.cookies.jar)
        assert (await client.get(BASE + '/session')).json()['loggedIn']
    assert not (tmp_path / 'bili').exists()
    async with gateway(tmp_path, login_response) as client:
        client.cookies.set('wmp_bili', token, path=BASE)
        assert not (await client.get(BASE + '/session')).json()['loggedIn']


@pytest.mark.parametrize('corrupt', [True, False])
async def test_expired_or_unreadable_saved_session_is_not_restored(tmp_path, monkeypatch, corrupt):
    import time
    async with gateway(tmp_path, login_response) as client:
        token = await sign_in(client, True)
        record, = (tmp_path / 'bili').glob('*.session')
        if corrupt:
            record.write_bytes(b'invalid')
        else:
            later = time.time() + 7210
            monkeypatch.setattr(time, 'time', lambda: later)
        result = await client.get(BASE + '/session', headers={'Cookie': 'wmp_bili=' + token})
        assert not result.json()['loggedIn']
        assert not record.exists()


async def test_remember_outlives_local_cap_but_respects_provider_expiry(tmp_path, monkeypatch):
    import time

    def long_session(request):
        if request.url.path.endswith('/poll'):
            return httpx.Response(200, json={'code': 0, 'data': {'code': 0}},
                                  headers={'set-cookie': 'SESSDATA=demo; Max-Age=31536000; Path=/'})
        return login_response(request)

    now = int(time.time())
    monkeypatch.setattr(time, 'time', lambda: now)
    async with gateway(tmp_path, long_session) as client:
        token = await sign_in(client, True)
        cookie = next(c for c in client.cookies.jar if c.name == 'wmp_bili')
        assert cookie.expires == now + 365 * 86400
    now += 179 * 86400
    async with gateway(tmp_path, long_session) as client:
        headers = {'Cookie': 'wmp_bili=' + token}
        assert (await client.get(BASE + '/session', headers=headers)).json()['loggedIn']
        now += 86401
        response = await client.get(BASE + '/session', headers=headers)
        assert response.json()['loggedIn']
        assert 'Max-Age=' + str(185 * 86400 - 1) in response.headers['set-cookie']
        now += 185 * 86400
        assert not (await client.get(BASE + '/session', headers=headers)).json()['loggedIn']
        assert not list((tmp_path / 'bili').glob('*.session'))


async def test_no_fixed_deadline_when_provider_has_none(tmp_path, monkeypatch):
    import time

    def unlimited(request):
        if request.url.path.endswith('/poll'):
            return httpx.Response(200, json={'code': 0, 'data': {'code': 0}},
                                  headers={'set-cookie': 'SESSDATA=demo; Path=/'})
        return login_response(request)

    now = int(time.time())
    monkeypatch.setattr(time, 'time', lambda: now)
    async with gateway(tmp_path, unlimited) as client:
        token = await sign_in(client, True)
    for _ in range(3):
        now += 360 * 86400
        async with gateway(tmp_path, unlimited) as client:
            client.cookies.set('wmp_bili', token, path=BASE)
            response = await client.get(BASE + '/session')
            assert response.json()['loggedIn']
            assert 'Max-Age=' + str(400 * 86400) in response.headers['set-cookie']
            assert (await client.post(BASE + '/qr')).json() == {'loggedIn': True}
    async with gateway(tmp_path, unlimited) as client:
        headers = {'Cookie': 'wmp_bili=' + token}
        await client.post(BASE + '/logout', headers=headers)
        assert not (await client.get(BASE + '/session', headers=headers)).json()['loggedIn']
