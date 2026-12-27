import base64
import secrets
import time

import httpx
import qrcode
from fastapi import APIRouter, Request, Response
from qrcode.image.svg import SvgPathImage

from .bilibili import HEADERS
from .bilibili_sessions import BiliSessions, Login
from .kugou import GatewayError

PREFIX = '/api/video/bilibili'
COOKIE = 'wmp_bili'
# 浏览器标识可滚动续期，平台凭据的到期时间不随之改变。
COOKIE_WINDOW = 400 * 86400
PASSPORT = 'https://passport.bilibili.com/x/passport-login/web/qrcode/'
router = APIRouter(prefix=PREFIX)


def accounts(request: Request) -> BiliSessions:
    return request.app.state.bili_accounts


def current(request: Request) -> Login | None:
    return accounts(request).get(request.cookies.get(COOKIE, ''))


def forget(request: Request):
    accounts(request).forget(request.cookies.get(COOKIE, ''))


def set_token(request: Request, response: Response, token: str, seconds: int | None = None):
    response.set_cookie(COOKIE, token, httponly=True, samesite='strict', path=PREFIX,
                        max_age=seconds, secure=request.url.scheme == 'https')


def require_local(request: Request):
    # 自定义请求头防止其他站点以表单方式触发登录、下载或退出。
    if request.headers.get('x-wmp-video') != '1':
        raise GatewayError(403, '请在播放器内操作')


async def passport(request: Request, action: str, **params):
    try:
        # 独立请求避免共享客户端在 CookieJar 中保留其他浏览器的登录凭据。
        async with httpx.AsyncClient(timeout=6, trust_env=False,
                                     transport=request.app.state.bili_login_transport) as client:
            result = await client.get(PASSPORT + action, params=params, headers=HEADERS)
        body = result.raise_for_status().json()
        if isinstance(body, dict) and body.get('code') == 0 and isinstance(body.get('data'), dict):
            return body['data'], result.cookies
    except (httpx.HTTPError, ValueError):
        pass
    raise GatewayError(502, 'B 站扫码服务暂不可用')


def renew_cookie(request: Request, response: Response, token: str, login: Login):
    seconds = COOKIE_WINDOW
    if login.expires is not None:
        seconds = min(seconds, int(login.expires) - int(time.time()))
    set_token(request, response, token, max(0, seconds))


@router.get('/session')
async def status(request: Request, response: Response):
    login = current(request)
    if not login or not login.session:
        return {'loggedIn': False}
    token = request.cookies[COOKIE]
    if token not in accounts(request).temporary:
        renew_cookie(request, response, token, login)
    return {'loggedIn': True}


@router.post('/qr')
async def qr(request: Request, response: Response):
    require_local(request)
    # 其他标签页可能已经完成扫码，避免旧页面重新申请二维码时清除有效登录。
    existing = await status(request, response)
    if existing['loggedIn']:
        return existing
    data, _ = await passport(request, 'generate')
    key, url = data.get('qrcode_key'), data.get('url')
    if not isinstance(key, str) or not key or not isinstance(url, str) or not url.startswith(
        ('https://account.bilibili.com/', 'https://passport.bilibili.com/')
    ):
        raise GatewayError(502, '无效的 B 站登录二维码')
    svg = qrcode.make(url, image_factory=SvgPathImage).to_string()
    forget(request)
    token = secrets.token_urlsafe(32)
    accounts(request).temporary[token] = Login(time.time() + 180, key=key)
    set_token(request, response, token)
    return {'image': 'data:image/svg+xml;base64,' + base64.b64encode(svg).decode('ascii')}


@router.post('/poll')
async def poll(request: Request, response: Response, remember: bool = False):
    require_local(request)
    login = current(request)
    if not login:
        return {'status': 'expired'}
    if login.session:
        return {'status': 'confirmed'}
    data, cookies = await passport(request, 'poll', qrcode_key=login.key)
    if current(request) is not login:
        return {'status': 'expired'}
    code = data.get('code')
    if code == 0:
        session = cookies.get('SESSDATA')
        if not session:
            raise GatewayError(502, 'B 站登录确认失败')
        now = int(time.time())
        expires = next((cookie.expires for cookie in cookies.jar if cookie.name == 'SESSDATA'), None)
        if not remember:
            expires = min(now + 86400, expires) if expires is not None else now + 86400
        if expires is not None and expires <= now:
            return {'status': 'expired'}
        confirmed = Login(expires, session=session)
        if remember:
            token = accounts(request).remember(confirmed)
            forget(request)
            renew_cookie(request, response, token, confirmed)
        else:
            accounts(request).temporary[request.cookies[COOKIE]] = confirmed
        return {'status': 'confirmed'}
    if code in (86101, 86090):
        return {'status': 'scanned' if code == 86090 else 'waiting'}
    forget(request)
    return {'status': 'expired'}


@router.post('/logout')
async def logout(request: Request, response: Response):
    require_local(request)
    forget(request)
    response.delete_cookie(COOKIE, path=PREFIX)
    return {'loggedIn': False}
