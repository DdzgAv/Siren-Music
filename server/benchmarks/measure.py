"""从 HTTP 客户端和独立网关进程外部采样。"""
import asyncio
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path
from time import perf_counter

from .local import TEXT

ROUTES = {
    'health': '/api/health',
    'search': '/api/search?q=sample&limit=20',
    'artist': '/api/search/artist?q=sample',
    'songs': '/api/artist/1/songs?limit=20',
    'stream': '/api/track/t1/url?quality=320',
    'session': '/api/video/bilibili/session',
}


def emit(event, **data):
    print(json.dumps({'event': event, **data}, ensure_ascii=False), flush=True)


def lyric(track):
    return f'/api/track/{track}/lyric?albumAudioId=1'


def distribution(samples):
    ordered = sorted(samples)
    return {
        f'p{p}_ms': round(ordered[math.ceil(len(ordered) * p / 100) - 1] * 1000, 3)
        for p in (50, 95, 99)
    }


def system_sample(pid):
    if not shutil.which('ps'):
        return {}
    stats = subprocess.check_output(['ps', '-p', str(pid), '-o', 'rss=,time='], text=True)
    rss, cpu = stats.split()
    cpu_s = 0
    for part in cpu.split(':'):
        cpu_s = 60 * cpu_s + float(part)
    result = {'rss_mib': round(int(rss) / 1024, 2), 'cpu_s': round(cpu_s, 2)}
    if sys.platform == 'linux':
        result['fds'] = len(list(Path(f'/proc/{pid}/fd').iterdir()))
    elif shutil.which('lsof'):
        rows = subprocess.check_output(['lsof', '-nP', '-p', str(pid), '-Ff'], text=True)
        result['fds'] = sum(line.startswith('f') and line[1:].isdigit() for line in rows.splitlines())
    return result


async def request(client, path):
    start = perf_counter()
    response = await client.get(path)
    elapsed = perf_counter() - start
    if response.status_code != 200 or not response.headers.get('x-request-id'):
        raise RuntimeError(f'响应错误或缺少请求标识，状态码 {response.status_code}')
    body = response.json()
    if path == ROUTES['health']:
        valid = body.get('ok') is True
    elif path == ROUTES['session']:
        valid = body == {'loggedIn': False}
    elif path == ROUTES['stream']:
        valid = body.get('url') == 'https://sample.invalid/test'
    elif path == ROUTES['artist']:
        valid = len(body.get('artists', [])) == 1
    elif path in (ROUTES['songs'], ROUTES['search']):
        valid = len(body.get('tracks', [])) == 20
    else:
        valid = body.get('lyric') == TEXT
    if not valid:
        raise RuntimeError('正常负载下响应体与固定样本不匹配')
    return elapsed


async def load(client, upstream, name, paths, concurrency):
    counts = upstream.calls.copy()
    queue = iter(paths)

    async def worker():
        return [await request(client, path) for path in queue]

    start = perf_counter()
    groups = await asyncio.gather(*(worker() for _ in range(concurrency)))
    elapsed = perf_counter() - start
    samples = [t for group in groups for t in group]
    calls = upstream.calls - counts
    emit('load', name=name, concurrency=concurrency, requests=len(samples),
         rps=round(len(samples) / elapsed, 1), **distribution(samples),
         upstream=calls.total(), candidates=calls['/search/lyric'], downloads=calls['/lyric'])
    return calls
