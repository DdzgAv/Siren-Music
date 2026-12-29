"""用真实套接字和子进程覆盖 ASGI 中间件链，日常回归不需要安装模型。"""
import asyncio
import json
import logging
import socket
import sys
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
import pytest
import uvicorn

from bff import separation
from bff.app import create_app
from bff.config import Settings

pytestmark = pytest.mark.anyio
URL = '/api/karaoke/separate'
HEADERS = {'origin': 'http://localhost:8080', 'content-type': 'application/octet-stream'}


@pytest.fixture
def anyio_backend():
    return 'asyncio'


async def until(predicate, timeout=3):
    async with asyncio.timeout(timeout):
        while not predicate():
            await asyncio.sleep(0.02)


@pytest.fixture
async def gateway(tmp_path, monkeypatch):
    work = tmp_path / 'jobs'
    work.mkdir()
    monkeypatch.setattr(separation, 'TemporaryDirectory', partial(TemporaryDirectory, dir=work))
    monkeypatch.setattr(separation, 'PYTHON', Path(sys.executable))
    monkeypatch.setattr(separation, 'WORKER', tmp_path)
    (tmp_path / 'separate.py').write_text("""
import sys, time
from pathlib import Path
source, target = map(Path, sys.argv[1:])
if source.read_bytes() == b'wait':
    target.write_bytes(b'partial')
    time.sleep(30)
else:
    target.write_bytes(b'RIFF')
""", encoding='utf-8')

    workers = []
    launch = asyncio.create_subprocess_exec

    async def track_worker(*args, **kwargs):
        proc = await launch(*args, **kwargs)
        workers.append(proc)
        return proc

    monkeypatch.setattr(asyncio, 'create_subprocess_exec', track_worker)
    app = create_app(Settings(session_file=tmp_path / 'session.json'))
    server = uvicorn.Server(uvicorn.Config(
        app, log_config=None, access_log=False, timeout_graceful_shutdown=2,
    ))
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
        task = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            await until(lambda: server.started)
            async with httpx.AsyncClient(base_url=f'http://127.0.0.1:{port}', trust_env=False) as client:
                yield client, port, work, workers, app.state.separation_lock
        finally:
            # 断言失败时也不在本机留下测试进程。
            for proc in workers:
                if proc.returncode is None:
                    proc.kill()
                    await proc.wait()
            server.should_exit = True
            await asyncio.wait_for(task, timeout=5)


async def send_body(port, data, declared_size):
    _, writer = await asyncio.open_connection('127.0.0.1', port)
    headers = ''.join(f'{key}: {value}\r\n' for key, value in HEADERS.items())
    request = (f'POST {URL} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n'
               f'{headers}Content-Length: {declared_size}\r\n\r\n')
    writer.write(request.encode() + data)
    await writer.drain()
    return writer


@pytest.mark.parametrize('during_upload', [True, False], ids=['upload', 'inference'])
async def test_real_disconnect_releases_job(gateway, during_upload, caplog):
    client, port, work, workers, lock = gateway
    caplog.set_level(logging.ERROR, logger='uvicorn.error')
    caplog.set_level(logging.INFO, logger='bff.request')
    writer = await send_body(port, b'wait', 4096 if during_upload else 4)
    try:
        # 等到各自阶段再关连接，防止只测到尚未处理请求的情形。
        marker = 'input' if during_upload else 'backing.wav'
        await until(lambda: any(work.glob(f'*/{marker}')))
        assert lock.locked()
        assert len(workers) == (0 if during_upload else 1)
        busy = await client.post(URL, content=b'next', headers=HEADERS)
        assert busy.status_code == 409
        assert busy.headers['cache-control'] == 'no-store'
    finally:
        writer.close()
        await writer.wait_closed()

    await until(lambda: not lock.locked() and not any(work.iterdir()))
    if during_upload:
        assert not workers
    else:
        assert workers[0].returncode not in (None, 0)

    result = await client.post(URL, content=b'next', headers=HEADERS)
    assert (result.status_code, result.content) == (200, b'RIFF')
    assert result.headers['content-type'] == 'audio/wav'
    assert result.headers['cache-control'] == 'no-store'
    assert result.headers['access-control-allow-origin'] == HEADERS['origin']
    await until(lambda: not any(work.iterdir()))
    assert workers[-1].returncode == 0 and not lock.locked()
    await until(lambda: sum(r.name == 'bff.request' for r in caplog.records) >= 3)
    events = [json.loads(r.getMessage()) for r in caplog.records if r.name == 'bff.request']
    assert len(events) == 3
    assert {e['status'] for e in events} == {409, 499, 200}
    cancelled = next(e for e in events if e['status'] == 499)
    assert cancelled['category'] == 'cancelled' and cancelled['level'] == 'INFO'
    assert {e['request_id'] for e in events} == {
        cancelled['request_id'], busy.headers['x-request-id'], result.headers['x-request-id'],
    }
    assert not [r for r in caplog.records if r.levelno >= logging.ERROR]
