import http from 'node:http'

const PORT = Number(process.env.PORT || 8787)
const UPSTREAM = (process.env.KUGOU_API_BASE || 'http://127.0.0.1:3000').replace(/\/+$/, '')

/** 内存 cookie 罐：登录态只在服务端，前端拿不到原始 cookie */
const cookies = new Map()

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
}

function cookieString() {
  return [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join('; ')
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
    send(res, 200, { ok: upstreamOk, provider: 'kugou', loggedIn: isLoggedIn() })
    return
  }

  if (path === '/api/search' && req.method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim()
    const limit = url.searchParams.get('limit') || '30'
    if (!q) {
      send(res, 400, { message: '缺少搜索关键词' })
      return
    }
    try {
      const { body } = await upstream('/search', { keywords: q, limit, page: 1 })
      const lists = body?.data?.lists ?? []
      const tracks = lists.map(normalizeTrack).filter(Boolean)
      send(res, 200, { tracks })
    } catch (error) {
      send(res, 502, { message: `搜索失败：${error?.message || '上游不可用'}` })
    }
    return
  }

  const trackMatch = path.match(/^\/api\/track\/([^/]+)\/url$/)
  if (trackMatch && req.method === 'GET') {
    const hash = decodeURIComponent(trackMatch[1] || '')
    const albumAudioId = url.searchParams.get('albumAudioId') || ''
    const quality = url.searchParams.get('quality') || '320'

    try {
      const { body } = await upstream('/song/url', {
        hash,
        album_audio_id: albumAudioId,
        quality,
        cookie: cookieString(),
      })
      const playUrl = pickUrl(body)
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

  if (path === '/api/login/qr' && req.method === 'GET') {
    try {
      const { body } = await upstream('/login/qr/key', { type: 'web' })
      const key = body?.data?.qrcode
      const image = body?.data?.qrcode_img
      if (!key) {
        send(res, 502, { message: '二维码生成失败' })
        return
      }
      send(res, 200, { key, image })
    } catch (error) {
      send(res, 502, { message: `登录服务不可用：${error?.message || ''}` })
    }
    return
  }

  if (path === '/api/login/qr/status' && req.method === 'GET') {
    const key = url.searchParams.get('key') || ''
    try {
      const { body } = await upstream('/login/qr/check', { key, cookie: cookieString() })
      const status = Number(body?.data?.status ?? 0)
      send(res, 200, { status, loggedIn: isLoggedIn() })
    } catch (error) {
      send(res, 502, { message: `登录状态查询失败：${error?.message || ''}` })
    }
    return
  }

  if (path === '/api/logout' && req.method === 'POST') {
    cookies.delete('token')
    cookies.delete('userid')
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
