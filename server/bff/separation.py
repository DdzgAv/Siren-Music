"""只接受从本机播放器提交的文件内容。子进程不继承网关凭据，也不接收 URL。"""
import asyncio
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from .config import SERVER_DIR
from .kugou import GatewayError

router = APIRouter(prefix='/api/karaoke')
WORKER = SERVER_DIR / 'separator'
PYTHON = WORKER / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
MAX_SIZE = 128 * 1024 * 1024
LOCAL_ORIGIN = re.compile(r'https?://(?:localhost|127\.0\.0\.1)(?::\d{1,5})?')
SETUP_HINT = '请先在项目目录执行 pnpm demucs:setup 安装本机分离模型'


async def separate(request: Request, source: Path, target: Path):
    if not PYTHON.is_file():
        raise GatewayError(503, SETUP_HINT)
    env = {k: os.environ[k] for k in ('PATH', 'HOME', 'SYSTEMROOT', 'TEMP', 'TMP', 'USERPROFILE')
           if k in os.environ}
    proc = await asyncio.create_subprocess_exec(
        str(PYTHON), '-I', str(WORKER / 'separate.py'), str(source), str(target),
        env=env, stdin=asyncio.subprocess.DEVNULL,
    )
    try:
        async with asyncio.timeout(1800):
            while proc.returncode is None:
                if await request.is_disconnected():
                    raise GatewayError(499, '已取消伴奏分离')
                try:
                    await asyncio.wait_for(proc.wait(), timeout=0.5)
                except TimeoutError:
                    continue
    except TimeoutError:
        raise GatewayError(504, '分离超时，请尝试较短的歌曲') from None
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()
    if proc.returncode == 2:
        raise GatewayError(422, '请使用 10 分钟内的单声道或立体声 WAV、MP3、FLAC')
    if proc.returncode == 3:
        raise GatewayError(503, SETUP_HINT)
    if proc.returncode or not target.is_file():
        raise GatewayError(500, 'Demucs 分离失败，请检查模型和可用内存')


BINARY = {'schema': {'type': 'string', 'format': 'binary'}}


@router.post(
    '/separate', response_class=FileResponse,
    summary='使用本机 Demucs 分离用户导入的歌曲',
    openapi_extra={'requestBody': {'required': True, 'content': {'application/octet-stream': BINARY}}},
    responses={200: {'description': '立体声伴奏', 'content': {'audio/wav': BINARY}}},
)
async def accompaniment(request: Request):
    if (request.url.hostname not in ('localhost', '127.0.0.1')
            or not LOCAL_ORIGIN.fullmatch(request.headers.get('origin', ''))):
        raise GatewayError(403, '只允许本机播放器分离伴奏')
    if request.headers.get('content-type') != 'application/octet-stream':
        raise GatewayError(415, '请发送本地音频文件')
    lock = request.app.state.separation_lock
    if lock.locked():
        raise GatewayError(409, '本机正在分离其他歌曲，请稍后重试')
    async with lock:
        directory = TemporaryDirectory(prefix='hydrogen-')
        source = Path(directory.name) / 'input'
        target = source.with_name('backing.wav')
        try:
            size = 0
            with source.open('wb') as dest:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > MAX_SIZE:
                        raise GatewayError(413, '音频超过 128 MB')
                    if chunk:
                        await asyncio.to_thread(dest.write, chunk)
            if not size:
                raise GatewayError(400, '本地音频为空')
            await separate(request, source, target)
            source.unlink()
            return FileResponse(target, media_type='audio/wav',
                                background=BackgroundTask(directory.cleanup))
        except BaseException:
            directory.cleanup()
            raise
