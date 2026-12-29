import hashlib
import json
import re
import time
from dataclasses import dataclass, field
from pathlib import Path
from tempfile import NamedTemporaryFile

from cryptography.fernet import Fernet, InvalidToken

from .errors import GatewayError


@dataclass
class Login:
    expires: float | None
    key: str = field(default='', repr=False)
    session: str = field(default='', repr=False)


class BiliSessions:
    def __init__(self, directory: Path):
        self.directory = directory
        self.temporary: dict[str, Login] = {}

    def path(self, token: str):
        return self.directory / (hashlib.sha256(token.encode()).hexdigest() + '.session')

    def prune_temporary(self):
        now = time.time()
        for key in list(self.temporary):
            expires = self.temporary[key].expires
            if expires is not None and expires <= now:
                del self.temporary[key]

    def get(self, token: str) -> Login | None:
        self.prune_temporary()
        if token in self.temporary:
            return self.temporary[token]
        if not re.fullmatch(r'[A-Za-z0-9_-]{43}', token):
            return None
        try:
            encrypted = self.path(token).read_bytes()
            raw = Fernet(token + '=').decrypt(encrypted)
            saved = json.loads(raw)
            if saved['expires'] is None or saved['expires'] > time.time():
                return Login(saved['expires'], session=saved['session'])
        except FileNotFoundError:
            return None
        except OSError:
            raise GatewayError(503, '无法读取本机 B 站登录记录') from None
        except (InvalidToken, ValueError, KeyError, TypeError):
            pass
        self.forget(token)
        return None

    def remember(self, login: Login) -> str:
        # 随机密钥仅随 HttpOnly Cookie 返回。磁盘只保留密文与不可逆的文件名。
        key = Fernet.generate_key()
        token = key.decode('ascii').rstrip('=')
        data = json.dumps({'session': login.session, 'expires': login.expires}).encode()
        encrypted = Fernet(key).encrypt(data)
        try:
            self.directory.mkdir(parents=True, mode=0o700, exist_ok=True)
            with NamedTemporaryFile(dir=self.directory, delete_on_close=False) as output:
                output.write(encrypted)
                output.close()
                Path(output.name).replace(self.path(token))
        except OSError:
            raise GatewayError(503, '无法保存 B 站登录，请检查本机存储权限') from None
        return token

    def forget(self, token: str):
        self.temporary.pop(token, None)
        if re.fullmatch(r'[A-Za-z0-9_-]{43}', token):
            try:
                self.path(token).unlink(missing_ok=True)
            except OSError:
                raise GatewayError(503, '无法清除本机 B 站登录记录') from None
