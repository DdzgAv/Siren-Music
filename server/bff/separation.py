"""接受本机或显式启用的同源 HTTPS 播放器提交的音频。子进程不继承网关凭据，也不接收 URL。"""
import asyncio
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from starlette.requests import ClientDisconnect

from . import api_docs as docs
from .config import SERVER_DIR
from .errors import GatewayError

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


async def save_upload(request: Request, source: Path):
    size = 0
    try:
        with source.open('wb') as dest:
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_SIZE:
                    raise GatewayError(413, '音频超过 128 MB')
                if chunk:
                    await asyncio.to_thread(dest.write, chunk)
    except ClientDisconnect:
        raise GatewayError(499, '已取消伴奏分离') from None
    if not size:
        raise GatewayError(400, '本地音频为空')


@router.post(
    '/separate', tags=[docs.KARAOKE], response_class=FileResponse,
    summary='使用 Demucs 分离用户导入的歌曲',
    openapi_extra={
        'parameters': [{'in': 'header', 'name': 'Origin', 'required': True,
                        'description': '浏览器自动发送，来自本机或配置的 HTTPS 同源站点',
                        'schema': {'type': 'string', 'example': 'http://localhost:8080'}}],
        'requestBody': {'required': True, 'description': '原始音频字节，不使用表单或 JSON',
                        'content': {'application/octet-stream': docs.BINARY}},
    },
    responses={
        200: {'description': '44.1 kHz 双声道 PCM16 伴奏', 'content': {'audio/wav': docs.BINARY}},
        **docs.errors({
            400: '音频为空', 403: '请求来源未获准', 409: '已有任务正在分离', 413: '音频超过 128 MiB',
            415: '请求类型错误', 422: '音频无法解码或格式、时长、声道或采样率不支持',
            500: '模型分离失败', 503: '分离环境或模型未就绪', 504: '分离超过 30 分钟',
        }),
    },
)
async def accompaniment(request: Request):
    """仅接受 10 分钟以内的单声道或双声道 WAV、MP3、FLAC，最大 128 MiB。
    每个进程同时处理一个任务。客户端断开连接时取消任务并清理临时文件。
    """
    origin = request.headers.get('origin', '')
    local = (request.url.hostname in ('localhost', '127.0.0.1')
             and LOCAL_ORIGIN.fullmatch(origin))
    # 只信任 ASGI 已识别的 HTTPS，代理必须保留原 Host，不能由请求头自行声明站点。
    site = os.environ.get('WMP_DEMUCS_ORIGIN', '').strip().rstrip('/')
    remote = (site.startswith('https://') and request.url.scheme == 'https'
              and origin == site == 'https://' + request.headers.get('host', ''))
    if not (local or remote):
        raise GatewayError(403, '本站未启用伴奏分离或请求来源不匹配')
    if request.headers.get('content-type') != 'application/octet-stream':
        raise GatewayError(415, '请发送本地音频文件')
    lock = request.app.state.separation_lock
    if lock.locked():
        raise GatewayError(409, '正在分离其他歌曲，请稍后重试')
    async with lock:
        directory = TemporaryDirectory(prefix='hydrogen-')
        source = Path(directory.name) / 'input'
        target = source.with_name('backing.wav')
        try:
            await save_upload(request, source)
            await separate(request, source, target)
            source.unlink()
            return FileResponse(target, media_type='audio/wav',
                                background=BackgroundTask(directory.cleanup))
        except BaseException:
            directory.cleanup()
            raise
