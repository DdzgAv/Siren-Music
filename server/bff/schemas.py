"""浏览器与网关的 JSON 契约。字段名沿用播放器使用的大小写。"""
from typing import Literal

from pydantic import BaseModel, Field


class ErrorResponse(BaseModel):
    message: str = Field(description='可直接展示的中文提示，业务判断请使用 HTTP 状态码')


class PageQuery(BaseModel):
    page: int = Field(1, ge=1, description='页码，从 1 开始')
    limit: int = Field(50, ge=1, description='每页返回的最大曲目数')


class KeywordQuery(BaseModel):
    q: str = Field('', description='搜索关键词，去除首尾空格后不可为空', examples=['静夜思'])


class SearchQuery(PageQuery, KeywordQuery):
    pass


class StreamQuery(BaseModel):
    albumAudioId: str = Field('', description='曲目 meta 中的专辑音频标识，可省略')
    quality: str = Field('128', description='请求音质，空值使用 128', examples=['128', '320'])


class LyricQuery(BaseModel):
    albumAudioId: str = Field('0', description='专辑音频标识，空值按 0 处理')
    duration: int = Field(0, ge=0, description='曲目时长（毫秒），未知时传 0')
    keyword: str = Field('', description='用于匹配歌词的曲名，可省略')


class QrStatusQuery(BaseModel):
    key: str = Field('', description='创建酷狗二维码时返回的标识，不可为空')


class HealthResponse(BaseModel):
    ok: bool = Field(description='酷狗上游是否可达，不能只判断 HTTP 状态码')
    provider: Literal['kugou'] = Field(description='当前在线音源')
    loggedIn: bool = Field(description='网关是否持有酷狗登录标识，不代表每首歌均可播放')
    cookieNames: list[str] = Field(description='仅返回会话字段名，不包含值')


class TrackMeta(BaseModel):
    albumAudioId: str | int | float = Field(description='取流和歌词查询使用的专辑音频标识')


class Track(BaseModel):
    id: str = Field(description='播放器曲目标识')
    sourceId: Literal['kugou'] = Field(description='音源标识')
    nativeId: str = Field(description='酷狗曲目 Hash')
    title: str = Field(description='歌曲名')
    artist: str = Field(description='歌手名')
    album: str = Field(description='专辑名')
    duration: int | float = Field(description='曲目时长（秒）')
    format: str = Field(description='音频格式，如 mp3')
    meta: TrackMeta = Field(description='音源相关标识')
    coverUrl: str | None = Field(None, description='封面地址，缺失时省略')


class TrackList(BaseModel):
    tracks: list[Track] = Field(description='本页曲目，无结果时为空数组')


class SearchResponse(TrackList):
    total: int | float = Field(description='匹配的曲目总数，上游未提供时使用本页数量')


class Artist(BaseModel):
    id: str = Field(description='歌手标识，按字符串返回')
    name: str = Field(description='歌手名')
    audioCount: int | float = Field(description='歌曲数量')
    albumCount: int | float = Field(description='专辑数量')
    avatar: str | None = Field(None, description='头像地址，缺失时省略')


class ArtistsResponse(BaseModel):
    artists: list[Artist] = Field(description='匹配的歌手列表')


class StreamResponse(BaseModel):
    url: str = Field(description='上游授权的临时播放地址，不包含音频文件')


class LyricResponse(BaseModel):
    lyric: str = Field(description='解码后的 LRC 歌词正文')


class QrResponse(BaseModel):
    key: str = Field(description='轮询酷狗扫码状态时使用的标识')
    image: str = Field(description='酷狗二维码图片数据')


class QrStatusResponse(BaseModel):
    status: int = Field(description='酷狗状态码，0 过期、1 等待扫码、2 待确认、4 已确认')
    loggedIn: bool = Field(description='网关当前是否有酷狗登录态')


class LogoutResponse(BaseModel):
    ok: bool = Field(description='是否已清除网关的酷狗登录标识')


class VideoQuery(BaseModel):
    link: str = Field('', description='BV 号、av 号、视频页链接或 b23.tv 短链，支持 ?p= 分 P',
                      examples=['BV1gG4y1c7f4'])


class VideoInfo(BaseModel):
    id: str = Field(description='视频 BV 号或 av 号')
    cid: str = Field(description='分 P 编号，按字符串返回')
    page: int = Field(description='分 P 序号，从 1 开始')
    duration: int = Field(description='所选分 P 时长（秒）')
    title: str = Field(description='分 P 标题或投稿标题')
    author: str | None = Field(None, description='投稿人，缺失时省略')
    poster: str = Field(description='封面或首帧地址，不可用时为空字符串')
    width: int = Field(description='投稿宽度（像素），未知时为 0')
    height: int = Field(description='投稿高度（像素），未知时为 0')


class VideoPart(BaseModel):
    id: str = Field(description='视频解析接口返回的 BV 号或 av 号')
    cid: str = Field(description='视频解析接口返回的分 P 编号，须为字符串')
    quality: int | None = Field(None, description='16、32、64、80 对应 360P、480P、720P、1080P，省略时取最高可用档')


class BiliSession(BaseModel):
    loggedIn: bool = Field(description='当前浏览器是否有 B 站登录态')


class BiliQrImage(BaseModel):
    image: str = Field(description='可直接展示的 SVG 二维码数据地址')


class BiliAlreadyLoggedIn(BaseModel):
    loggedIn: Literal[True] = Field(description='当前浏览器已登录，无需再次扫码')


class BiliPollQuery(BaseModel):
    remember: bool = Field(False, description='确认后是否在本机保持登录，播放器默认显式传 true')


class BiliPollResponse(BaseModel):
    status: Literal['waiting', 'scanned', 'confirmed', 'expired'] = Field(
        description='依次表示等待扫码、已扫码待确认、已确认、二维码已过期',
    )
