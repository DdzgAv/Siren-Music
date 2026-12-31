import { readAudioDuration } from '@/adapters/audio/duration'
import type { Track } from '@/core/source/types'
import { getFileHandle } from '@/sources/local/file-index'
import { fileKey } from '@/sources/local/origins'

export function onlineBackingKey(track: Track) {
  if (track.sourceId !== 'kugou' || !track.id) throw new Error('无法识别酷狗歌曲')
  return 'htdemucs-v1:kugou:' + track.id.toLowerCase()
}

export async function checkLinkedFile(file: File, duration: number, signal: AbortSignal) {
  if (!/\.(wav|mp3|flac)$/i.test(file.name)) throw new Error('请选择 WAV、MP3 或 FLAC 文件')
  if (!file.size || file.size > 128 * 1024 * 1024) throw new Error('请选择 128 MB 以内的非空文件')
  const seconds = await readAudioDuration(file, signal)
  if (seconds > 600) throw new Error('AI 分离支持 10 分钟以内的歌曲')
  if (duration > 0 && Math.abs(seconds - duration) > 2)
    throw new Error('文件与当前歌曲时长相差超过 2 秒，请选择同一版本')
}

export async function getSeparationInput(track: Track) {
  if (track.sourceId !== 'local') throw new Error('仅支持导入的本地歌曲')
  const handle = getFileHandle(fileKey(track))
  if (!handle) throw new Error('请重新授权本地文件')
  const file = await handle.getFile()
  if (file.size > 128 * 1024 * 1024 || track.duration > 600)
    throw new Error('AI 分离支持 128 MB、10 分钟以内的歌曲')
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  const digest = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
  return { file, key: 'htdemucs-v1:' + digest }
}

export async function separateBacking(file: File, signal: AbortSignal): Promise<Blob> {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname)
  signal.throwIfAborted()
  if (!local) {
    if (location.protocol !== 'https:') throw new Error('远程分离需要 HTTPS，本机可使用 localhost')
    const accepted = window.confirm(
      '将本次歌曲或伴唱片段发送到 ' +
        location.origin +
        ' 的服务器进行 Demucs 分离。仅发送有权处理的音乐，不发送麦克风录音。是否继续？',
    )
    if (!accepted) throw new Error('已取消服务器分离')
    signal.throwIfAborted()
  }
  const endpoint = local ? 'http://127.0.0.1:8787' : location.origin
  const response = await fetch(endpoint + '/api/karaoke/separate', {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': 'application/octet-stream' },
    credentials: local ? 'omit' : 'same-origin',
    mode: local ? 'cors' : 'same-origin',
    redirect: 'error',
    signal,
  }).catch(() => {
    signal.throwIfAborted()
    throw new Error(local ? '无法连接本机分离服务，请检查 pnpm server' : '无法连接本站分离服务')
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(
      response.status === 404
        ? '未找到伴奏分离接口，请检查网关配置'
        : data?.message || '分离失败，请重试',
    )
  }
  if (!response.headers.get('Content-Type')?.startsWith('audio/wav'))
    throw new Error('分离服务没有返回 WAV 伴奏')
  return response.blob()
}
