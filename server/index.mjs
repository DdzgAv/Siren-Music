import http from 'node:http'
import fs from 'node:fs'

const PORT = Number(process.env.PORT || 8787)
const UPSTREAM = (process.env.KUGOU_API_BASE || 'http://127.0.0.1:3000').replace(/\/+$/, '')

/** cookie 罐：只在服务端，前端拿不到原始 cookie；持久化到本地文件 */
const cookies = new Map()
const lyricCache = new Map()
const SESSION_FILE = new URL('./.session.json', import.meta.url)

function loadSession() {
  try {
    const data = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'))
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === 'string') cookies.set(key, value)
    }
  } catch {
    // 首次启动没有会话文件
  }
}

function saveSession() {
  try {
    fs.writeFileSync(SESSION_FILE, JSON.stringify(Object.fromEntries(cookies)), { mode: 0o600 })
  } catch {
    // 忽略磁盘错误
  }
}

loadSession()

function loadEnvCookie() {
  const raw = process.env.KUGOU_COOKIE || ''
  for (const part of raw.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    cookies.set(part.slice(0, index).trim(), part.slice(index + 1).trim())
  }
}
loadEnvCookie()

function absorbCookies(headers) {
  const list = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : []
  for (const entry of list) {
    const pair = entry.split(';')[0] || ''
    const index = pair.indexOf('=')
    if (index === -1) continue
    const name = pair.slice(0, index).trim()
    const value = pair.slice(index + 1).trim()
    if (name) cookies.set(name, value)
  }
  if (list.length > 0) saveSession()
}

function cookieString() {
  return [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join(';')
}

/** 取流只带认证 cookie；带设备指纹会和上游签名冲突，触发 20028 */
const AUTH_COOKIE_KEYS = ['token', 'userid', 'vip_token', 'vip_type', 't1', 'dfid']

function authCookieString() {
  return AUTH_COOKIE_KEYS.filter((key) => cookies.has(key))
    .map((key) => `${key}=${cookies.get(key)}`)
    .join(';')
}

function isLoggedIn() {
  return cookies.has('token') && cookies.has('userid')
}

async function upstream(path, params = {}) {
  const url = new URL(UPSTREAM + path)
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    url.searchParams.set(key, String(value))
  }
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  absorbCookies(response.headers)
  const text = await response.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = { raw: text }
  }
  return { status: response.status, body }
}

function normalizeTrack(item) {
  const hash = item.FileHash || item.HQFileHash || item.SQFileHash
  if (!hash) return null
  return {
    id: hash,
    sourceId: 'kugou',
    nativeId: hash,
    title: item.SongName || '未知歌曲',
    artist: item.SingerName || '未知艺术家',
    album: item.AlbumName || '未知专辑',
    duration: Number(item.Duration) || 0,
    format: 'mp3',
    coverUrl: typeof item.Image === 'string' ? item.Image.replace('{size}', '480') : undefined,
    meta: { albumAudioId: item.MixSongID ?? item.AlbumID ?? 0 },
  }
}

function pickUrl(body) {
  const data = body?.data ?? body
  if (Array.isArray(data)) return data[0]?.url
  if (typeof data?.url === 'string') return data.url
  if (Array.isArray(data?.url)) return data.url[0]
  if (typeof body?.url === 'string') return body.url
  if (Array.isArray(body?.url)) return body.url[0]
  return null
}

function send(res, status, payload) {
  const data = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
    'cache-control': 'no-store',
  })
  res.end(data)
}

async function handle(req, res) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const path = url.pathname

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type',
    })
    res.end()
    return
  }

  if (path === '/api/health') {
    let upstreamOk
    try {
      const probe = await fetch(UPSTREAM + '/', { signal: AbortSignal.timeout(2000) })
      upstreamOk = probe.status < 500
    } catch {
      upstreamOk = false
    }
    send(res, 200, {
      ok: upstreamOk,
      provider: 'kugou',
      loggedIn: isLoggedIn(),
      cookieNames: [...cookies.keys()],
    })
    return
  }

  if (path === '/api/search' && req.method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim()
    const limit = url.searchParams.get('limit') || '50'
    const page = url.searchParams.get('page') || '1'
    if (!q) {
      send(res, 400, { message: '缺少搜索关键词' })
      return
    }
    try {
      const { body } = await upstream('/search', {
        keywords: q,
        limit,
        pagesize: limit,
        page,
      })
      const lists = body?.data?.lists ?? []
      const tracks = lists.map(normalizeTrack).filter(Boolean)
      send(res, 200, { tracks, total: Number(body?.data?.total) || tracks.length })
    } catch (error) {
      send(res, 502, { message: `搜索失败：${error?.message || '上游不可用'}` })
    }
    return
  }

  if (path === '/api/search/artist' && req.method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim()
    if (!q) {
      send(res, 400, { message: '缺少搜索关键词' })
      return
    }
    try {
      const { body } = await upstream('/search', {
        type: 'author',
        keywords: q,
        pagesize: 12,
        page: 1,
      })
      const lists = body?.data?.lists ?? []
      const artists = lists.map((item) => ({
        id: String(item.AuthorId),
        name: item.AuthorName || '未知歌手',
        avatar: item.Avatar || undefined,
        audioCount: Number(item.AudioCount) || 0,
        albumCount: Number(item.AlbumCount) || 0,
      }))
      send(res, 200, { artists })
    } catch (error) {
      send(res, 502, { message: `歌手搜索失败：${error?.message || '上游不可用'}` })
    }
    return
  }

  const artistSongsMatch = path.match(/^\/api\/artist\/([^/]+)\/songs$/)
  if (artistSongsMatch && req.method === 'GET') {
    const id = decodeURIComponent(artistSongsMatch[1] || '')
    const page = url.searchParams.get('page') || '1'
    const pagesize = url.searchParams.get('limit') || '50'
    try {
      const { body } = await upstream('/artist/audios', { id, page, pagesize })
      const lists = Array.isArray(body?.data) ? body.data : []
      const tracks = lists
        .map((item) => {
          const hash = item.hash || item.hash_128 || item.hash_320
          if (!hash) return null
          return {
            id: hash,
            sourceId: 'kugou',
            nativeId: hash,
            title: item.audio_name || item.songname || '未知歌曲',
            artist: item.author_name || '未知艺术家',
            album: item.album_name || '未知专辑',
            duration: Number(item.timelength) / 1000 || 0,
            format: item.extname || 'mp3',
            coverUrl: undefined,
            meta: { albumAudioId: item.album_audio_id ?? 0 },
          }
        })
        .filter(Boolean)
      send(res, 200, { tracks })
    } catch (error) {
      send(res, 502, { message: `歌手歌曲获取失败：${error?.message || '上游不可用'}` })
    }
    return
  }

  const trackMatch = path.match(/^\/api\/track\/([^/]+)\/url$/)
  if (trackMatch && req.method === 'GET') {
    const hash = decodeURIComponent(trackMatch[1] || '')
    const albumAudioId = url.searchParams.get('albumAudioId') || ''
    const requestedQuality = url.searchParams.get('quality') || '128'

    try {
      let { body } = await upstream('/song/url', {
        hash,
        album_audio_id: albumAudioId,
        quality: requestedQuality,
        cookie: authCookieString(),
      })
      let playUrl = pickUrl(body)

      // 320/flac 往往需要 VIP；没有地址时回退到 128
      if (!playUrl && requestedQuality !== '128') {
        const fallback = await upstream('/song/url', {
          hash,
          album_audio_id: albumAudioId,
          quality: '128',
          cookie: authCookieString(),
        })
        body = fallback.body
        playUrl = pickUrl(body)
      }
      if (playUrl) {
        send(res, 200, { url: playUrl })
        return
      }
      const message = String(body?.error || body?.message || '')
      if (body?.errcode === 20028 || message.includes('验证')) {
        send(res, 401, { message: '需要登录酷狗账号（风控校验）' })
        return
      }
      send(res, 502, { message: '上游没有返回播放地址' })
    } catch (error) {
      send(res, 502, { message: `取流失败：${error?.message || '上游不可用'}` })
    }
    return
  }

  const lyricMatch = path.match(/^\/api\/track\/([^/]+)\/lyric$/)
  if (lyricMatch && req.method === 'GET') {
    const hash = decodeURIComponent(lyricMatch[1] || '')
    const albumAudioId = url.searchParams.get('albumAudioId') || '0'
    const duration = url.searchParams.get('duration') || '0'
    const keyword = url.searchParams.get('keyword') || ''

    if (lyricCache.has(hash)) {
      send(res, 200, { lyric: lyricCache.get(hash) })
      return
    }

    try {
      const found = await upstream('/search/lyric', {
        hash,
        album_audio_id: albumAudioId,
        duration,
        keywords: keyword,
        cookie: authCookieString(),
      })
      const candidates = found.body?.candidates ?? []
      const candidate = candidates[0]

      if (!candidate?.id || !candidate?.accesskey) {
        send(res, 404, { message: '没有找到歌词' })
        return
      }

      const downloaded = await upstream('/lyric', {
        id: candidate.id,
        accesskey: candidate.accesskey,
        fmt: 'lrc',
        decode: true,
        cookie: authCookieString(),
      })
      const lyric = downloaded.body?.decodeContent || ''
      lyricCache.set(hash, lyric)
      send(res, 200, { lyric })
    } catch (error) {
      send(res, 502, { message: `歌词获取失败：${error?.message || ''}` })
    }
    return
  }

  if (path === '/api/login/qr' && req.method === 'GET') {
    try {
      const keyResponse = await upstream('/login/qr/key', { type: 'web', timestamp: Date.now() })
      const key = keyResponse.body?.data?.qrcode || keyResponse.body?.data?.unikey || ''
      if (!key) {
        send(res, 502, { message: '二维码 key 生成失败' })
        return
      }

      // 必须先 key 再 create；key 接口自带的图对应的是另一个会话
      const created = await upstream('/login/qr/create', { key, qrimg: 1, timestamp: Date.now() })
      const image =
        created.body?.data?.base64 ||
        created.body?.data?.qrimg ||
        keyResponse.body?.data?.qrcode_img ||
        ''

      send(res, 200, { key, image })
    } catch (error) {
      send(res, 502, { message: `登录服务不可用：${error?.message || ''}` })
    }
    return
  }

  if (path === '/api/login/qr/status' && req.method === 'GET') {
    const key = url.searchParams.get('key') || ''
    try {
      const { body } = await upstream('/login/qr/check', {
        key,
        cookie: cookieString(),
        timestamp: Date.now(),
      })
      const status = Number(body?.data?.status ?? 0)
      console.log(`[login] status=${status} cookies=${[...cookies.keys()].join(',')}`)
      send(res, 200, { status, loggedIn: isLoggedIn() })
    } catch (error) {
      send(res, 502, { message: `登录状态查询失败：${error?.message || ''}` })
    }
    return
  }

  if (path === '/api/logout' && req.method === 'POST') {
    cookies.delete('token')
    cookies.delete('userid')
    saveSession()
    send(res, 200, { ok: true })
    return
  }

  send(res, 404, { message: 'not found' })
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    send(res, 500, { message: error?.message || 'internal error' })
  })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[bff] http://127.0.0.1:${PORT}  upstream=${UPSTREAM}`)
})
