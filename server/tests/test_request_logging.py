"""网关完成日志和脱敏边界。"""
import asyncio
import json
import logging
import re

import httpx
import pytest
from fastapi import HTTPException, Request
from starlette.responses import StreamingResponse

from bff.app import create_app
from bff.config import Settings

pytestmark = pytest.mark.anyio
LOGGER = 'bff.request'
SECRET = 'private-marker'


@pytest.fixture
def anyio_backend():
    return 'asyncio'


@pytest.fixture
async def client(tmp_path, caplog):
    caplog.set_level(logging.INFO, logger=LOGGER)

    async def upstream(request):
        if request.url.path == '/':
            return httpx.Response(503, text=SECRET)
        if request.url.host in ('passport.bilibili.com', 'api.bilibili.com'):
            raise httpx.ReadTimeout(SECRET)
        if request.url.path == '/search':
            if request.url.params['keywords'] == 'timeout':
                raise httpx.ReadTimeout(SECRET)
            item = {'FileHash': 'song', 'SongName': {'unexpected': SECRET}}
            return httpx.Response(200, json={'data': {'lists': [item]}})
        if request.url.path == '/song/url':
            return httpx.Response(200, json={'errcode': 20028, 'error': SECRET})
        raise AssertionError('unexpected upstream')

    settings = Settings(session_file=tmp_path / 's.json', bili_session_dir=tmp_path / 'sessions')
    app = create_app(settings, transport=httpx.MockTransport(upstream))

    @app.get('/api/test/{item}')
    async def test_endpoint(item: str, request: Request):
        if item == 'cancel':
            raise asyncio.CancelledError
        if item == 'error':
            raise RuntimeError(SECRET)
        if item == 'http':
            raise HTTPException(403, detail=SECRET)
        await asyncio.sleep(0.01)
        return {'id': request.state.request_id}

    @app.get('/api/stream')
    async def stream():
        async def chunks():
            yield b'chunk'
            await asyncio.sleep(0.02)
            raise RuntimeError(SECRET)
        return StreamingResponse(chunks())

    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as http:
            yield http


def events(caplog):
    records = [r for r in caplog.records if r.name == LOGGER]
    assert records
    for record in records:
        assert SECRET not in record.getMessage() and record.exc_info is None
    return [json.loads(r.getMessage()) for r in records]


async def test_concurrent_request_ids_and_template_only(client, caplog):
    responses = await asyncio.gather(*(
        client.get(f'/api/test/{SECRET}{i}?key={SECRET}', headers={
            'Authorization': 'Bearer ' + SECRET, 'Cookie': 'token=' + SECRET,
            'X-Request-ID': SECRET, 'Origin': 'http://localhost:8080',
        }) for i in range(5)
    ))
    logs = events(caplog)
    ids = {r.headers['x-request-id'] for r in responses}
    assert len(ids) == len(logs) == 5
    assert ids == {r.json()['id'] for r in responses} == {e['request_id'] for e in logs}
    for r in responses:
        assert r.headers['cache-control'] == 'no-store'
        assert 'x-request-id' in r.headers['access-control-expose-headers'].lower()
    for event in logs:
        assert re.fullmatch('[0-9a-f]{32}', event['request_id'])
        assert event['route'] == '/api/test/{item}' and event['method'] == 'GET'
        assert event['status'] == 200 and event['category'] == 'success'
        assert event['duration_ms'] >= 9


@pytest.mark.parametrize('path, status, category', [
    ('/search?q=private-marker&limit=invalid', 400, 'validation'),
    ('/track/private-marker/url', 401, 'authentication'),
    ('/missing/private-marker?token=private-marker', 404, 'not_found'),
    ('/search?q=timeout', 502, 'timeout'),
    ('/search?q=private-marker', 502, 'invalid_response'),
    ('/test/error', 500, 'internal'),
    ('/test/http', 403, 'forbidden'),
])
async def test_safe_errors_and_categories(client, caplog, path, status, category):
    result = await client.get('/api' + path, headers={'Origin': 'http://localhost:8080'})
    assert result.status_code == status and set(result.json()) == {'message'}
    assert SECRET not in result.text
    assert result.headers['cache-control'] == 'no-store'
    assert result.headers['access-control-allow-origin'] == 'http://localhost:8080'
    event, = events(caplog)
    assert event['category'] == category and event['status'] == status
    assert event['request_id'] == result.headers['x-request-id']
    if status == 404:
        assert event['route'] == 'unmatched'


async def test_invalid_body_is_not_logged(client, caplog):
    result = await client.post('/api/video/bilibili/file', json={'id': SECRET, 'quality': SECRET})
    assert result.status_code == 400 and SECRET not in result.text
    event, = events(caplog)
    assert event['route'] == '/api/video/bilibili/file'
    assert event['category'] == 'validation'


async def test_health_unavailable_remains_http_200(client, caplog):
    result = await client.get('/api/health')
    assert result.status_code == 200 and result.json()['ok'] is False
    event, = events(caplog)
    assert event['status'] == 200 and event['category'] == 'upstream_unavailable'
    assert event['level'] == 'WARNING'


@pytest.mark.parametrize('action', ['qr', 'file'])
async def test_bili_timeout_keeps_gateway_status(client, caplog, action):
    result = await client.post('/api/video/bilibili/' + action, headers={'X-WMP-Video': '1'},
                               json={'id': 'BV1234567890', 'cid': '1'})
    assert result.status_code == 502 and set(result.json()) == {'message'}
    assert SECRET not in result.text
    event, = events(caplog)
    assert event['category'] == 'timeout' and event['level'] == 'ERROR'


async def test_async_cancellation_is_propagated(client, caplog):
    with pytest.raises(asyncio.CancelledError):
        await client.get('/api/test/cancel')
    event, = events(caplog)
    assert event['status'] == 499 and event['category'] == 'cancelled'


async def test_stream_failure_does_not_send_second_response(client, caplog):
    with pytest.raises(RuntimeError) as caught:
        await client.get('/api/stream')
    assert SECRET not in str(caught.value)
    event, = events(caplog)
    assert event['status'] == 200 and event['category'] == 'stream_error'
    assert event['duration_ms'] >= 19
