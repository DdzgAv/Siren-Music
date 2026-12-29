import base64
import secrets
import time
from typing import Annotated

import httpx
import qrcode
from fastapi import APIRouter, Query, Request, Response
from qrcode.image.svg import SvgPathImage

from . import api_docs as docs, schemas
from .bilibili import HEADERS
from .bilibili_sessions import BiliSessions, Login
from .errors import GatewayError

PREFIX = '/api/video/bilibili'
COOKIE = 'wmp_bili'
# 浏览器标识可滚动续期，平台凭据的到期时间不随之改变。
COOKIE_WINDOW = 400 * 86400
PASSPORT = 'https://passport.bilibili.com/x/passport-login/web/qrcode/'
router = APIRouter(prefix=PREFIX, tags=[docs.BILI_ACCOUNT],
                   responses=docs.errors({503: '无法读取、保存或清理本机登录记录'}))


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
    except httpx.TimeoutException:
        raise GatewayError(502, 'B 站扫码服务暂不可用', timeout=True) from None
    except (httpx.HTTPError, ValueError):
        pass
    raise GatewayError(502, 'B 站扫码服务暂不可用')


def renew_cookie(request: Request, response: Response, token: str, login: Login):
    seconds = COOKIE_WINDOW
    if login.expires is not None:
        seconds = min(seconds, int(login.expires) - int(time.time()))
    set_token(request, response, token, max(0, seconds))


@router.get('/session', summary='查询 B 站登录状态', response_model=schemas.BiliSession,
            response_description='当前浏览器的登录状态')
async def status(request: Request, response: Response):
    """检查当前浏览器会话。选择保持登录时续期浏览器标识，平台授权到期后需重新扫码。"""
    login = current(request)
    if not login or not login.session:
        return {'loggedIn': False}
    token = request.cookies[COOKIE]
    if token not in accounts(request).temporary:
        renew_cookie(request, response, token, login)
    return {'loggedIn': True}


@router.post('/qr', summary='请求 B 站登录二维码', openapi_extra=docs.VIDEO_POST,
             response_model=schemas.BiliQrImage | schemas.BiliAlreadyLoggedIn,
             response_description='二维码图片或已登录标记',
             responses=docs.errors({403: '缺少播放器请求标记', 502: '二维码服务异常'}))
async def qr(request: Request, response: Response):
    """二维码有效期 180 秒。已登录时只返回 loggedIn=true，保留已有会话。"""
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


@router.post('/poll', summary='轮询 B 站扫码状态', openapi_extra=docs.VIDEO_POST,
             response_model=schemas.BiliPollResponse, response_description='本次扫码进度',
             responses=docs.errors({400: '保持登录参数无效', 403: '缺少播放器请求标记', 502: '扫码确认失败'}))
async def poll(request: Request, response: Response, params: Annotated[schemas.BiliPollQuery, Query()]):
    """使用申请二维码的浏览器轮询。未保持登录时临时会话最长 24 小时，保持登录时遵循平台期限。"""
    require_local(request)
    remember = params.remember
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


@router.post('/logout', summary='退出 B 站登录', openapi_extra=docs.VIDEO_POST,
             response_model=schemas.BiliSession, response_description='退出后 loggedIn 为 false',
             responses=docs.errors({403: '缺少播放器请求标记'}))
async def logout(request: Request, response: Response):
    """清除当前浏览器关联的本机会话，不影响其他浏览器或酷狗会话。"""
    require_local(request)
    forget(request)
    response.delete_cookie(COOKIE, path=PREFIX)
    return {'loggedIn': False}
