"""固定浏览器可见的接口契约，不依赖真实账号、上游或分离模型。"""
import re

import httpx
import pytest

from bff.app import create_app
from bff.config import Settings

VIDEO = '/api/video/bilibili'
SEPARATE = '/api/karaoke/separate'
STREAM = '/api/track/{track_id}/url'
LYRIC = '/api/track/{track_id}/lyric'
SONGS = '/api/artist/{artist_id}/songs'
ROUTES = {
    '/api/health': ('get', 'HealthResponse'),
    '/api/search': ('get', 'SearchResponse'),
    '/api/search/artist': ('get', 'ArtistsResponse'),
    SONGS: ('get', 'TrackList'),
    STREAM: ('get', 'StreamResponse'),
    LYRIC: ('get', 'LyricResponse'),
    '/api/login/qr': ('get', 'QrResponse'),
    '/api/login/qr/status': ('get', 'QrStatusResponse'),
    '/api/logout': ('post', 'LogoutResponse'),
    VIDEO: ('get', 'VideoInfo'),
    VIDEO + '/session': ('get', 'BiliSession'),
    VIDEO + '/qr': ('post', 'BiliQrImage|BiliAlreadyLoggedIn'),
    VIDEO + '/poll': ('post', 'BiliPollResponse'),
    VIDEO + '/logout': ('post', 'BiliSession'),
    VIDEO + '/file': ('post', 'video/mp4'),
    SEPARATE: ('post', 'audio/wav'),
}
DEFAULTS = {
    '/api/search': {'q': '', 'limit': 50, 'page': 1},
    '/api/search/artist': {'q': ''},
    SONGS: {'page': 1, 'limit': 50},
    STREAM: {'albumAudioId': '', 'quality': '128'},
    LYRIC: {'albumAudioId': '0', 'keyword': '', 'duration': 0},
    '/api/login/qr/status': {'key': ''},
    VIDEO: {'link': ''},
    VIDEO + '/poll': {'remember': False},
}
BINARY = {'type': 'string', 'format': 'binary'}


@pytest.fixture
def anyio_backend():
    return 'asyncio'


@pytest.fixture(scope='module')
def spec():
    return create_app(Settings()).openapi()


def chinese(text):
    return re.search('[一-鿿]', text)


def test_chinese_docs_cover_all_routes(spec):
    assert set(spec['paths']) == set(ROUTES)
    tags = {tag['name'] for tag in spec['tags']}
    assert all(chinese(tag) for tag in tags)
    for name, model in spec['components']['schemas'].items():
        for field in model['properties'].values():
            assert chinese(field['description']), name


@pytest.mark.parametrize('path', ROUTES)
def test_endpoint_contract(spec, path):
    method, expected = ROUTES[path]
    assert set(spec['paths'][path]) == {method}
    op = spec['paths'][path][method]
    assert chinese(op['summary']) and chinese(op['description'])
    assert op['tags'] and set(op['tags']) <= {tag['name'] for tag in spec['tags']}
    params = op.get('parameters', [])
    assert all(chinese(p['description']) for p in params)
    query = [p for p in params if p['in'] == 'query']
    assert not any(p['required'] for p in query)
    assert {p['name']: p['schema']['default'] for p in query} == DEFAULTS.get(path, {})
    assert {p['name'] for p in params if p['in'] == 'path' and p['required']} == set(re.findall(r'{(\w+)}', path))
    if method == 'get':
        assert 'requestBody' not in op
    if method == 'post' and path.startswith(VIDEO):
        header = next(p for p in params if p['in'] == 'header' and p['name'] == 'X-WMP-Video')
        assert header['required'] and header['schema']['default'] == '1'
        assert '403' in op['responses']

    for code, response in op['responses'].items():
        assert chinese(response['description'])
        if code != '200':
            assert response['content']['application/json']['schema']['$ref'] == '#/components/schemas/ErrorResponse'
    assert ('422' in op['responses']) == (path == SEPARATE)
    content = op['responses']['200']['content']
    if expected in ('audio/wav', 'video/mp4'):
        assert content == {expected: {'schema': BINARY}}
    else:
        schema = content['application/json']['schema']
        refs = {item['$ref'].split('/')[-1] for item in schema.get('anyOf', [schema])}
        assert refs == set(expected.split('|'))


def test_binary_contracts_and_business_errors(spec):
    paths = spec['paths']
    sep = paths[SEPARATE]['post']
    assert sep['requestBody']['content'] == {'application/octet-stream': {'schema': BINARY}}
    assert sep['requestBody']['required']
    assert {'400', '403', '409', '413', '415', '422', '500', '503', '504'} <= sep['responses'].keys()
    video = paths[VIDEO + '/file']['post']
    assert video['requestBody']['content']['application/json']['schema']['$ref'].endswith('/VideoPart')
    assert set(spec['components']['schemas']['VideoPart']['required']) == {'id', 'cid'}
    assert {'Content-Length', 'X-Video-Quality', 'X-Video-Options', 'X-Video-Width', 'X-Video-Height'} <= (
        video['responses']['200']['headers'].keys()
    )
    assert {'400', '401', '403', '409', '413', '502'} <= video['responses'].keys()
    assert {'401', '502'} <= paths[STREAM]['get']['responses'].keys()
    assert {'400', '404', '502'} <= paths[LYRIC]['get']['responses'].keys()


@pytest.mark.anyio
async def test_swagger_and_exact_json_contract(tmp_path, spec):
    def upstream(request):
        if request.url.path == '/search':
            if request.url.params['keywords'] == 'bad':
                item = {'FileHash': 'x', 'SongName': {'unexpected': 'private'}}
            else:
                item = {'FileHash': 'song', 'Duration': 2.5, 'MixSongID': '00123'}
            return httpx.Response(200, json={'data': {'lists': [item]}})
        assert request.url.path == '/song/url'
        assert request.url.params['album_audio_id'] == '00123'
        assert request.url.params['quality'] == '128'
        return httpx.Response(200, json={'url': 'https://audio.test/a'})

    app = create_app(Settings(session_file=tmp_path / 'session.json'), transport=httpx.MockTransport(upstream))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://local') as client:
            docs = await client.get('/api/docs')
            assert docs.status_code == 200 and 'SwaggerUIBundle' in docs.text
            assert '/api/openapi.json' in docs.text
            assert (await client.get('/api/openapi.json')).json() == spec
            result = await client.get('/api/search?q=test&extra=ignored')
            track = result.json()['tracks'][0]
            assert 'coverUrl' not in track
            assert track['duration'] == 2.5 and track['meta'] == {'albumAudioId': '00123'}
            url = await client.get('/api/track/song/url?albumAudioId=00123&quality=')
            assert url.json() == {'url': 'https://audio.test/a'}
            invalid = await client.get('/api/search?q=bad')
            assert invalid.status_code == 502 and set(invalid.json()) == {'message'}
            assert 'private' not in invalid.text
