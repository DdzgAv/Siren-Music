import type { Track } from '@/core/source/types'

export interface ScriptSource {
  id: string
  name: string
  version: string
  code: string
  enabled: boolean
}

export function describeScript(fileName: string, code: string) {
  if (!/\.js$/i.test(fileName) || !code.trim() || code.length > 524288)
    throw new Error('请选择非空的 JS 音源文件，最大 512 KB')
  const field = (key: string) =>
    code
      .slice(0, 4096)
      .match(new RegExp('@' + key + '[ \\t]+([^\\r\\n*]+)'))?.[1]
      .trim()
  return {
    name: (field('name') || fileName.slice(0, -3)).slice(0, 60),
    version: (field('version') || '—').slice(0, 24),
  }
}

// 脚本文本通过消息交给无同源权限的子页，只在独立 Worker 中解析，禁止直接联网。
const frameHtml = `<!doctype html><meta http-equiv="Content-Security-Policy"
content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; connect-src 'none'">
<script>
onmessage=({data,ports})=>{
  onmessage=null
  const port=ports[0]
  const worker=new Worker(URL.createObjectURL(new Blob([data],{type:'text/javascript'})))
  worker.onerror=()=>port.postMessage({kind:'error'})
  worker.onmessage=e=>port.postMessage(e.data)
  port.onmessage=e=>worker.postMessage(e.data)
}
</script>`

const bridge = `
let listener, serial=0
const pending=new Map()
const fail=()=>postMessage({kind:'error'})
self.lx={
  env:'desktop',version:'2.0.0',
  EVENT_NAMES:{request:'request',inited:'inited',updateAlert:'updateAlert'},
  on(name,callback){if(name==='request')listener=callback},
  send(name,manifest){
    if(name==='inited')queueMicrotask(()=>postMessage({kind:'ready',supported:typeof listener==='function' && manifest.status!==false &&
      !!manifest.sources?.kg?.actions?.includes('musicUrl'), quality:manifest.sources?.kg?.qualitys?.[0]}))
  },
  request(url,options,callback){
    const id=++serial
    pending.set(id,callback)
    postMessage({kind:'request',id,url,options})
    return ()=>pending.delete(id)
  }
}
self.onmessage=async({data})=>{
  try{
    if(data.kind==='resolve'){
      const url=await listener(data.payload)
      postMessage({kind:'result',url})
    }else{
      const callback=pending.get(data.id)
      pending.delete(data.id)
      callback?.(data.error?new Error(data.error):null,data.response,data.response?.body)
    }
  }catch{fail()}
}
`

export function allowedUrl(input: unknown) {
  if (typeof input !== 'string' || input.length > 4096) throw new Error('音源地址无效')
  const url = new URL(input)
  if (url.protocol !== 'https:' || url.username || url.password || url.origin === location.origin)
    throw new Error('音源仅支持独立的 HTTPS 地址')
  return url
}

const active = new Map<string, Set<() => void>>()
const grants = new Map<string, Set<string>>()
export function revokeAccess(id: string) {
  grants.delete(id)
  active.get(id)?.forEach((abort) => abort())
}

function approve(source: ScriptSource, input: unknown) {
  const url = allowedUrl(input)
  const origins = grants.get(source.id) ?? new Set<string>()
  if (!origins.has(url.origin)) {
    if (
      !window.confirm(
        '允许「' +
          source.name +
          '」在本次页面使用期间访问 ' +
          url.origin +
          '？该服务可能收到歌曲信息。仅授权你信任的服务。',
      )
    )
      throw new Error('已拒绝音源访问')
    origins.add(url.origin)
    grants.set(source.id, origins)
  }
  return url.href
}

export function runScript(
  source: ScriptSource,
  track?: Track,
  signal?: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const frame = document.createElement('iframe')
    frame.hidden = true
    frame.sandbox.add('allow-scripts')
    const { port1: port, port2 } = new MessageChannel()
    const controller = new AbortController()
    const abort = () => finish('已取消解析')
    const timeout = setTimeout(() => finish('音源响应超时'), track ? 15000 : 5000)
    const jobs = active.get(source.id) ?? new Set()
    jobs.add(abort)
    active.set(source.id, jobs)
    let ready = false
    let requests = 0
    function finish(error: string, value = '') {
      if (controller.signal.aborted) return
      jobs.delete(abort)
      if (!jobs.size) active.delete(source.id)
      clearTimeout(timeout)
      controller.abort()
      signal?.removeEventListener('abort', abort)
      port.close()
      frame.remove()
      if (error) reject(new Error(error))
      else resolve(value)
    }
    signal?.addEventListener('abort', abort, { once: true })
    port.onmessage = async ({ data }) => {
      if (controller.signal.aborted) return
      try {
        if (data?.kind === 'ready' && !ready) {
          if (!data.supported) return finish('需要支持酷狗 kg / musicUrl 的 LX 脚本')
          ready = true
          if (!track) return finish('')
          const {
            nativeId: hash,
            title: name,
            artist: singer,
            album: albumName,
            duration,
            meta,
          } = track
          port.postMessage({
            kind: 'resolve',
            payload: {
              source: 'kg',
              action: 'musicUrl',
              info: {
                type: typeof data.quality === 'string' ? data.quality : '128k',
                musicInfo: {
                  hash,
                  name,
                  singer,
                  albumName,
                  duration,
                  source: 'kg',
                  albumAudioId: meta?.albumAudioId,
                },
              },
            },
          })
        } else if (data?.kind === 'result' && ready && track) {
          finish('', approve(source, data.url))
        } else if (data?.kind === 'request') {
          if (!track || !ready || ++requests > 6)
            return finish('脚本初始化期间不允许联网，或请求次数过多')
          const options = data.options ?? {}
          const method = String(options.method ?? 'GET').toUpperCase()
          if (!['GET', 'POST'].includes(method)) return finish('仅支持 GET 和 POST')
          const url = approve(source, data.url)
          const response = await fetch(url, {
            method,
            credentials: 'omit',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            signal: controller.signal,
            headers: options.headers,
            body: method === 'POST' ? options.body : undefined,
          })
          const raw = await response.text()
          if (raw.length > 1048576) return finish('音源响应过大')
          let body: unknown = raw
          try {
            body = JSON.parse(raw)
          } catch {
            /* 纯文本响应 */
          }
          port.postMessage({
            id: data.id,
            response: {
              statusCode: response.status,
              body,
              headers: Object.fromEntries(response.headers),
            },
          })
        } else finish('音源执行失败，请检查脚本格式和兼容性')
      } catch (e) {
        finish(
          e instanceof TypeError
            ? '地址无效或音源不支持跨域请求'
            : e instanceof Error
              ? e.message
              : '音源解析失败',
        )
      }
    }
    frame.onload = () =>
      frame.contentWindow?.postMessage(bridge + '\n;(()=>{\n' + source.code + '\n})()', '*', [
        port2,
      ])
    frame.srcdoc = frameHtml
    document.body.appendChild(frame)
  })
}
