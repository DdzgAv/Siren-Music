"""真实 HTTP 客户端 → 独立网关进程 → 受控的本机上游。"""
import asyncio
import json
import socket
import sys
from collections import Counter
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlsplit

import httpx
import uvicorn

from bff.__main__ import log_config
from bff.app import create_app
from bff.config import Settings

HOST = '127.0.0.1'
TEXT = 'x' * 4096
DELAY = 0.005


class LocalProvider:
    """只实现本次测试会用到的几个 HTTP/1.1 响应，支持主动断开和暂停服务。"""

    def __init__(self):
        self.calls = Counter()
        self.anchors = 0
        self.connections = set()
        self.port = 0
        self.fault = None

    async def start(self):
        self.server = await asyncio.start_server(self.connection, HOST, self.port, reuse_address=True)
        self.port = self.server.sockets[0].getsockname()[1]

    async def stop(self):
        self.server.close()
        for writer in list(self.connections):
            writer.close()
        await self.server.wait_closed()

    def reply(self, path, params):
        if path == '/':
            return {'ok': True}
        if path == '/search':
            if params.get('type') == ['author']:
                return {'data': {'lists': [{'AuthorId': 1, 'AuthorName': 'sample'}]}}
            return {'data': {'total': 20, 'lists': [
                {'FileHash': f't{i}', 'SongName': f'sample-{i}', 'Duration': 60} for i in range(20)
            ]}}
        if path == '/artist/audios':
            return {'data': [{'hash': f't{i}', 'timelength': 60000} for i in range(20)]}
        if path == '/song/url':
            if params.get('quality') == ['320']:
                return {'data': []}
            return {'url': 'https://sample.invalid/test'}
        if path == '/search/lyric':
            if params["hash"] == ["anchor"]:
                self.anchors += 1
            return {'candidates': [{'id': params['hash'][0], 'accesskey': 'fixture'}]}
        if path == '/lyric':
            return {'decodeContent': TEXT}
        raise ValueError('测试中出现未定义的上游路径')

    async def connection(self, reader, writer):
        self.connections.add(writer)
        try:
            while line := await reader.readline():
                target = urlsplit(line.split()[1].decode())
                size = 0
                while (header := await reader.readline()) not in (b'\r\n', b''):
                    if header.lower().startswith(b'content-length:'):
                        size = int(header.split(b':')[1])
                await reader.readexactly(size)
                self.calls[target.path] += 1
                if self.fault == 'drop':
                    return
                if self.fault == 'stall':
                    await asyncio.wait_for(reader.read(1), 15)
                    return
                if self.fault == 'budget':
                    await asyncio.sleep(5)
                else:
                    await asyncio.sleep(DELAY)
                payload = self.reply(target.path, parse_qs(target.query))
                data = json.dumps(payload).encode()
                writer.write(
                    b'HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n'
                    b'Set-Cookie: fixture=stable; Path=/\r\n'
                    + f'Content-Length: {len(data)}\r\n\r\n'.encode() + data
                )
                await writer.drain()
        except (ConnectionError, asyncio.IncompleteReadError, TimeoutError):
            pass
        finally:
            self.connections.discard(writer)
            writer.close()


async def serve(port, root):
    # 不加载开发环境的 .env 和用户会话。单进程、日志和超时配置沿用实际应用。
    app = create_app(Settings(upstream=f'http://{HOST}:{port}', session_file=root / 'test.json',
                              bili_session_dir=root / 'unused'))
    server = uvicorn.Server(uvicorn.Config(app, access_log=False, log_config=log_config()))
    with socket.socket() as sock:
        sock.bind((HOST, 0))
        task = asyncio.create_task(server.serve(sockets=[sock]))
        while not server.started:
            if task.done():
                await task
                raise RuntimeError('网关启动失败')
            await asyncio.sleep(0.01)
        print(sock.getsockname()[1], flush=True)
        await task


@asynccontextmanager
async def isolated():
    upstream = LocalProvider()
    await upstream.start()
    try:
        with TemporaryDirectory() as tmp, (Path(tmp) / 'gateway.log').open('wb') as log:
            proc = await asyncio.create_subprocess_exec(
                sys.executable, '-m', 'benchmarks.local', str(upstream.port), tmp,
                stdout=asyncio.subprocess.PIPE, stderr=log, stdin=asyncio.subprocess.DEVNULL,
            )
            try:
                line = await asyncio.wait_for(proc.stdout.readline(), timeout=10)
                if not line.strip().isdigit():
                    raise RuntimeError('隔离网关未能启动')
                async with httpx.AsyncClient(
                    base_url=f'http://{HOST}:{int(line)}', trust_env=False, timeout=15,
                    limits=httpx.Limits(max_connections=64, max_keepalive_connections=64),
                ) as client:
                    yield client, upstream, proc.pid
            finally:
                if proc.returncode is None:
                    proc.terminate()
                    try:
                        await asyncio.wait_for(proc.wait(), 10)
                    except TimeoutError:
                        proc.kill()
                        await proc.wait()
    finally:
        await upstream.stop()


if __name__ == '__main__':
    asyncio.run(serve(int(sys.argv[1]), Path(sys.argv[2])))
