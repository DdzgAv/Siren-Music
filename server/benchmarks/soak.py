"""持续占满歌词缓存，并在实际有效期前后检查同一个热键。"""
import asyncio
import sys
from time import perf_counter

from bff.kugou import LYRIC_CAPACITY, LYRIC_TTL

from .local import isolated
from .measure import ROUTES, distribution, emit, load, lyric, request, system_sample


async def soak(seconds):
    async with isolated() as (client, upstream, pid):
        await request(client, ROUTES['health'])
        emit('idle', **system_sample(pid))
        await load(client, upstream, 'fill', [lyric(i) for i in range(LYRIC_CAPACITY)], 8)
        anchor = lyric('anchor')
        await request(client, anchor)
        initial = upstream.calls.copy()
        start = perf_counter()
        refreshes = []
        samples = []
        tick = 0
        next_report = 60
        emit('filled', **system_sample(pid))
        while (elapsed := perf_counter() - start) < seconds:
            cold = lyric(f'unique-{tick}')
            batch = [ROUTES[name] for name in ('health', 'search', 'songs', 'session', 'stream')]
            batch += [anchor, cold, cold]
            samples.extend(await asyncio.gather(*(request(client, path) for path in batch)))
            if upstream.anchors > len(refreshes) + 1:
                refreshes.append(round(elapsed, 2))
                emit('refresh', after_s=refreshes[-1])
            tick += 1
            elapsed = perf_counter() - start
            if elapsed >= next_report:
                emit('sample', seconds=round(elapsed, 1), requests=len(samples),
                     **distribution(samples[-480:]), **system_sample(pid))
                next_report += 60
            # 每秒发一组，单次批量请求如明显超时则终止，避免积压后突发补发。
            delay = min(seconds, tick) - elapsed
            if delay > 0:
                await asyncio.sleep(delay)
            elif elapsed > tick + 1:
                raise RuntimeError('负载未跟上采样周期，请检查系统是否休眠或过载')
        calls = upstream.calls - initial
        emit('soak', seconds=round(perf_counter() - start, 1), requests=len(samples), upstream=calls.total(),
             candidates=calls['/search/lyric'], downloads=calls['/lyric'],
             refreshes=refreshes, **distribution(samples), **system_sample(pid))
        if seconds > LYRIC_TTL + 3 and (not refreshes or abs(refreshes[0] - LYRIC_TTL) > 2):
            raise RuntimeError('实际歌词缓存刷新时间偏离配置')


if __name__ == '__main__':
    asyncio.run(soak(int(sys.argv[1])))
