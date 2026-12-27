import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import dotenv_values

SERVER_DIR = Path(__file__).resolve().parents[1]


@dataclass(frozen=True)
class Settings:
    upstream: str = 'http://127.0.0.1:3000'
    port: int = 8787
    session_file: Path = SERVER_DIR / '.session.json'
    cookie: str = field(default='', repr=False)
    bili_session_dir: Path = Path.home() / '.local' / 'share' / 'web-music-player' / 'bilibili'

    @classmethod
    def from_env(cls):
        config = {**dotenv_values(SERVER_DIR / '.env'), **os.environ}
        return cls(
            upstream=(config.get('KUGOU_API_BASE') or cls.upstream).rstrip('/'),
            port=int(config.get('PORT') or cls.port),
            session_file=Path(config.get('KUGOU_SESSION_FILE') or cls.session_file),
            cookie=config.get('KUGOU_COOKIE') or '',
        )
