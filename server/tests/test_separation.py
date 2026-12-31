import asyncio
from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest

from bff import separation
from bff.app import create_app
from bff.kugou import GatewayError

pytestmark = pytest.mark.anyio
URL = '/api/karaoke/separate'
HEADERS = {'origin': 'http://localhost:8080', 'content-type': 'application/octet-stream'}


@pytest.fixture
def anyio_backend():
    return 'asyncio'


@pytest.fixture
async def client():
    app = create_app()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                 base_url='http://127.0.0.1:8787') as http:
        yield http


async def test_local_file_only_and_limits(client, monkeypatch):
    worker = AsyncMock()
    monkeypatch.setattr(separation, 'separate', worker)
    monkeypatch.setattr(separation, 'MAX_SIZE', 3)
    for headers, data, status in (
        ({'origin': 'https://example.invalid'}, b'a', 403),
        ({'host': 'example.invalid'}, b'a', 403),
        ({'content-type': 'application/json'}, b'{}', 415),
        ({}, b'', 400),
        ({}, b'1234', 413),
    ):
        result = await client.post(URL, headers={**HEADERS, **headers}, content=data)
        assert result.status_code == status
        assert set(result.json()) == {'message'}
    worker.assert_not_called()


async def test_separation_only_one_job_and_cleanup(client, monkeypatch):
    started = asyncio.Event()
    finish = asyncio.Event()
    paths = []

    async def worker(request, source, target):
        paths.append(source.parent)
        assert source.read_bytes() == b'audio'
        started.set()
        await finish.wait()
        target.write_bytes(b'RIFF')

    monkeypatch.setattr(separation, 'separate', worker)
    first = asyncio.create_task(client.post(URL, headers=HEADERS, content=b'audio'))
    await asyncio.wait_for(started.wait(), timeout=3)
    busy = await client.post(URL, headers=HEADERS, content=b'another')
    finish.set()
    result = await first
    assert busy.status_code == 409
    assert result.content == b'RIFF'
    assert result.headers['content-type'] == 'audio/wav'
    assert result.headers['cache-control'] == 'no-store'
    assert len(paths) == 1 and not paths[0].exists()


async def test_failed_worker_cleans_up_and_unlocks(client, monkeypatch):
    paths = []

    async def worker(request, source, target):
        paths.append(source.parent)
        raise GatewayError(422, '无法识别音频')

    monkeypatch.setattr(separation, 'separate', worker)
    for _ in range(2):
        result = await client.post(URL, headers=HEADERS, content=b'invalid')
        assert result.status_code == 422
        assert not paths[-1].exists()


async def test_missing_model_environment(client, monkeypatch, tmp_path):
    monkeypatch.setattr(separation, 'PYTHON', tmp_path / 'missing')
    result = await client.post(URL, headers=HEADERS, content=b'audio')
    assert result.status_code == 503
    assert 'pnpm demucs:setup' in result.json()['message']


async def test_disconnect_kills_worker_and_does_not_pass_session(client, monkeypatch):
    class Process:
        returncode = None

        def kill(self):
            self.returncode = -9

        async def wait(self):
            return self.returncode

    proc = Process()
    launch = AsyncMock(return_value=proc)
    monkeypatch.setattr(separation, 'PYTHON', Path(__file__))
    monkeypatch.setenv('KUGOU_COOKIE', 'test')
    monkeypatch.setattr(asyncio, 'create_subprocess_exec', launch)
    request = AsyncMock()
    request.is_disconnected.return_value = True
    with pytest.raises(GatewayError) as error:
        await separation.separate(request, Path('input'), Path('output'))
    assert error.value.status == 499
    assert proc.returncode == -9
    assert 'KUGOU_COOKIE' not in launch.call_args.kwargs['env']


async def test_https_site_must_be_explicit_and_same_origin(client, monkeypatch):
    site = 'https://sing.example:8443'
    headers = {**HEADERS, 'origin': site}

    async def worker(request, source, target):
        assert source.read_bytes() == b'music'
        target.write_bytes(b'RIFF')

    mock = AsyncMock(side_effect=worker)
    monkeypatch.setattr(separation, 'separate', mock)
    monkeypatch.delenv('WMP_DEMUCS_ORIGIN', raising=False)
    assert (await client.post(site + URL, headers=headers, content=b'music')).status_code == 403
    monkeypatch.setenv('WMP_DEMUCS_ORIGIN', site)
    for dest, origin in (
        (site, ''), (site, 'https://sing.example'), (site, site + '.invalid'),
        ('https://other.example', site), ('http://sing.example:8443', site),
    ):
        result = await client.post(dest + URL, headers={**headers, 'origin': origin}, content=b'music')
        assert result.status_code == 403
    mock.assert_not_called()
    result = await client.post(site + URL, headers=headers, content=b'music')
    assert result.status_code == 200 and result.content == b'RIFF'
    mock.assert_awaited_once()
