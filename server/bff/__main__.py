import uvicorn
from uvicorn.config import LOGGING_CONFIG

from .app import create_app
from .config import Settings


def log_config():
    # 默认访问日志和 HTTP 客户端的调试日志会打印含查询参数的 URL。
    return {
        **LOGGING_CONFIG,
        'handlers': {
            **LOGGING_CONFIG['handlers'],
            'request_json': {'class': 'logging.StreamHandler', 'stream': 'ext://sys.stderr'},
        },
        'loggers': {
            **LOGGING_CONFIG['loggers'],
            'bff.request': {'handlers': ['request_json'], 'level': 'INFO', 'propagate': False},
            'httpx': {'level': 'WARNING'},
            'httpcore': {'level': 'WARNING'},
        },
    }


def main():
    settings = Settings.from_env()
    uvicorn.run(create_app(settings), host='127.0.0.1', port=settings.port,
                access_log=False, log_config=log_config())


if __name__ == '__main__':
    main()
