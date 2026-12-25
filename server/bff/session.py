import json
import logging
from pathlib import Path
from tempfile import NamedTemporaryFile

logger = logging.getLogger(__name__)
AUTH_COOKIE_KEYS = ('token', 'userid', 'vip_token', 'vip_type', 't1', 'dfid')


class Session:
    def __init__(self, path: Path, cookie: str):
        self.path = path
        self.cookies: dict[str, str] = {}
        try:
            data = json.loads(path.read_text(encoding='utf-8'))
            if isinstance(data, dict):
                self.cookies.update((key, value) for key, value in data.items() if isinstance(value, str))
        except FileNotFoundError:
            pass
        except (OSError, ValueError):
            logger.warning('无法读取酷狗登录会话')
        for part in cookie.split(';'):
            self.set_pair(part)

    def set_pair(self, pair: str) -> bool:
        name, separator, value = pair.partition('=')
        name = name.strip()
        if not name or not separator:
            return False
        self.cookies[name] = value.strip()
        return True

    def absorb(self, headers: list[str]) -> None:
        changed = False
        for entry in headers:
            if self.set_pair(entry.split(';', 1)[0]):
                changed = True
        if changed:
            self.save()

    def save(self) -> None:
        temporary = None
        try:
            # 写完再替换，启动时也能继续读取旧版的 JSON 格式。
            with NamedTemporaryFile(dir=self.path.parent, mode='w', encoding='utf-8', delete=False) as output:
                temporary = Path(output.name)
                json.dump(self.cookies, output, ensure_ascii=False)
            temporary.replace(self.path)
        except OSError:
            logger.warning('无法保存酷狗登录会话')
        finally:
            if temporary is not None:
                try:
                    temporary.unlink(missing_ok=True)
                except OSError:
                    logger.warning('无法清理酷狗会话临时文件')

    @property
    def logged_in(self) -> bool:
        return 'token' in self.cookies and 'userid' in self.cookies

    def as_query(self, *, auth_only=False) -> str:
        names = AUTH_COOKIE_KEYS if auth_only else self.cookies
        return ';'.join(f'{key}={self.cookies[key]}' for key in names if key in self.cookies)

    def logout(self) -> None:
        self.cookies.pop('token', None)
        self.cookies.pop('userid', None)
        self.save()
