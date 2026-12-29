"""用 python -m benchmarks --help 查看本机网关的隔离验证方法。"""
import argparse
import asyncio

from .local import DELAY, isolated
from .measure import ROUTES, emit, load, lyric, request
from .soak import soak


async def pressure(samples):
    async with isolated() as (client, upstream, _):
        await request(client, lyric('warm'))
        for concurrency in (1, 8, 32):
            await asyncio.gather(*(request(client, ROUTES['health']) for _ in range(concurrency)))
            for name, path in ROUTES.items():
                await load(client, upstream, name, [path] * samples, concurrency)
            await load(client, upstream, 'hot', [lyric('warm')] * samples, concurrency)
            await load(client, upstream, 'cold', [lyric(f'{concurrency}-{i}') for i in range(samples)], concurrency)
            await request(client, lyric('warm'))
            await load(client, upstream, 'burst', [lyric(f'burst-{concurrency}')] * concurrency, concurrency)

        # 串行轮询使命中与并发请求合并可以分别计数。
        paths = [lyric(f'mix-{i % 32}') for i in range(160)]
        calls = await load(client, upstream, 'reuse', paths, 1)
        emit('cache', hits=len(paths) - calls['/search/lyric'], requests=len(paths))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest='action', required=True)
    perf = actions.add_parser('load', help='单用户、8 和 32 并发，含缓存冷启动')
    perf.add_argument('--samples', type=int, default=128, help='各常规场景的请求数，至少 32')
    long_run = actions.add_parser('soak', help='低负载持续运行，超过半小时可观测实际 TTL')
    long_run.add_argument('--seconds', type=int, default=1920)
    args = parser.parse_args()
    emit('setup', mode=args.action, delay_ms=DELAY * 1000)
    if args.action == 'load':
        if args.samples < 32:
            parser.error('--samples 至少为 32')
        asyncio.run(pressure(args.samples))
    else:
        if args.seconds < 1:
            parser.error('--seconds 必须大于零')
        asyncio.run(soak(args.seconds))


if __name__ == '__main__':
    main()
