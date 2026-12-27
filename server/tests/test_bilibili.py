import httpx
import pytest

from bff.app import create_app
from bff.config import Settings

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return 'asyncio'


async def query(tmp_path, link, handler):
    app = create_app(Settings(session_file=tmp_path / 'session.json', cookie='token=demo'),
                     transport=httpx.MockTransport(handler))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
            return await client.get('/api/video/bilibili', params={'link': link})


async def test_short_link_resolves_one_part_without_forwarding_cookies(tmp_path):
    def respond(request):
        assert 'cookie' not in request.headers
        if request.url.host == 'b23.tv':
            assert str(request.url) == 'https://b23.tv/test'
            return httpx.Response(302, headers={
                'location': 'https://www.bilibili.com/video/BV1234567890/?p=2&tracking=ignored',
                'set-cookie': 'session=private',
            })
        if request.url.path == '/x/web-interface/view':
            return httpx.Response(503)
        assert str(request.url) == 'https://api.bilibili.com/x/player/pagelist?bvid=BV1234567890'
        return httpx.Response(200, json={'code': 0, 'data': [
            {'page': 1, 'cid': 1, 'part': 'A', 'duration': 45},
            {'page': 2, 'cid': 20, 'part': 'B', 'duration': 90, 'dimension': {'width': 1280, 'height': 720},
             'first_frame': 'http://i1.hdslb.com/bfs/frame.jpg'},
        ]})

    response = await query(tmp_path, 'https://b23.tv/test?share=1', respond)
    assert response.json() == {
        'id': 'BV1234567890', 'page': 2, 'cid': '20', 'title': 'B', 'duration': 90,
        'width': 1280, 'height': 720, 'poster': 'https://i1.hdslb.com/bfs/frame.jpg',
    }


@pytest.mark.parametrize('link', ['av123', 'https://m.bilibili.com/video/av123/?share=1'])
async def test_av_number(tmp_path, link):
    def respond(request):
        assert request.url.params['aid'] == '123'
        return httpx.Response(200, json={'code': 0, 'data': [
            {'page': 1, 'cid': 3, 'duration': 1, 'first_frame': 'https://other.test/image'},
        ]})

    assert (await query(tmp_path, link, respond)).json()['poster'] == ''


@pytest.mark.parametrize('link', ['', 'https://bilibili.com.bad.test/video/av1',
                                  'https://www.bilibili.com/video/av1?p=-1', 'ftp://b23.tv/test'])
async def test_invalid_links_stay_local(tmp_path, link):
    response = await query(tmp_path, link, lambda _: pytest.fail('unexpected request'))
    assert response.status_code == 400


async def test_short_link_cannot_forward_to_other_hosts(tmp_path):
    def respond(request):
        assert request.url.host == 'b23.tv'
        return httpx.Response(302, headers={'location': 'https://other.test/video/av1'})

    assert (await query(tmp_path, 'b23.tv/test', respond)).status_code == 400


@pytest.mark.parametrize('body,status', [({'code': -404}, 404), ({'code': 0, 'data': []}, 404),
                                         ({'code': 0, 'data': [{'page': 1}]}, 502), ({'code': -412}, 502)])
async def test_missing_or_invalid_metadata(tmp_path, body, status):
    result = await query(tmp_path, 'BV1234567890', lambda _: httpx.Response(200, json=body))
    assert result.status_code == status
    assert result.json()['message']


@pytest.mark.parametrize('pic,expected', [
    ('http://i0.hdslb.com/bfs/archive/cover.jpg', 'https://i0.hdslb.com/bfs/archive/cover.jpg'),
    ('https://other.test/bfs/archive/cover.jpg', 'https://i1.hdslb.com/bfs/frame.jpg'),
])
async def test_archive_poster_and_selected_part(tmp_path, pic, expected):
    def respond(request):
        assert 'cookie' not in request.headers
        assert str(request.url) == 'https://api.bilibili.com/x/web-interface/view?bvid=BV1234567890'
        return httpx.Response(200, json={'code': 0, 'data': {
            'pic': pic, 'owner': {'name': '投稿者'}, 'pages': [
                {'page': 1, 'cid': 1, 'duration': 30},
                {'page': 2, 'cid': 2, 'part': '第二段', 'duration': 75,
                 'first_frame': 'https://i1.hdslb.com/bfs/frame.jpg'},
            ],
        }})

    video = (await query(tmp_path, 'https://www.bilibili.com/video/BV1234567890?p=2', respond)).json()
    assert video['poster'] == expected
    assert video['author'] == '投稿者'
    assert (video['title'], video['cid'], video['duration']) == ('第二段', '2', 75)
