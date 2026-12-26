import { onScopeDispose, ref, shallowRef, watch } from 'vue'
import { usePlayerStore } from '@/stores/player'
import {
  checkLinkedFile,
  getSeparationInput,
  onlineBackingKey,
  separateBacking,
} from '@/services/demucs'
import { loadBacking, removeBacking, saveBacking } from '@/services/recording-db'

export function useDemucs() {
  const player = usePlayerStore()
  const url = ref('')
  const message = ref('')
  const busy = ref(false)
  const cached = ref(false)
  const buffer = shallowRef<AudioBuffer>()
  let controller: AbortController | undefined
  let key = ''

  function clear() {
    controller?.abort()
    controller = undefined
    if (url.value) URL.revokeObjectURL(url.value)
    url.value = ''
    buffer.value = undefined
    cached.value = false
    busy.value = false
    message.value = ''
    key = ''
  }

  async function run(ctx: AudioContext, signal: AbortSignal, cacheOnly: boolean, file?: File) {
    const track = player.current
    if (!track) return
    const online = track.sourceId === 'kugou'
    if (online) {
      key = onlineBackingKey(track)
      if (file) await checkLinkedFile(file, track.duration || player.duration, signal)
    } else {
      const input = await getSeparationInput(track)
      signal.throwIfAborted()
      key = input.key
      file = input.file
    }
    signal.throwIfAborted()
    let blob = await loadBacking(key).catch(() => undefined)
    signal.throwIfAborted()
    cached.value = Boolean(blob)
    if (!blob) {
      if (!file || cacheOnly) {
        message.value = ''
        return
      }
      message.value = 'Demucs 正在本机分离，可能需要几分钟…'
      blob = await separateBacking(file, signal)
      signal.throwIfAborted()
    }
    message.value = '正在加载伴奏…'
    // 监听原唱时仍用这份本机伴奏跟随播放时钟录制。
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
    signal.throwIfAborted()
    if (!cached.value) {
      const saved = await saveBacking(
        {
          key,
          title: track.title,
          artist: track.artist,
          createdAt: Date.now(),
          size: blob.size,
        },
        blob,
      ).then(
        () => true,
        () => false,
      )
      signal.throwIfAborted()
      cached.value = saved
    }
    buffer.value = decoded
    url.value = URL.createObjectURL(blob)
    message.value = !cached.value
      ? '本地缓存失败，请下载伴奏'
      : online
        ? '已关联本机伴奏，下次进入 K 歌自动加载'
        : '伴奏已保存在此浏览器'
  }

  async function generate(file?: File, cacheOnly = false) {
    const ctx = player.getKaraokeContext()
    if (!ctx || busy.value || url.value) return
    if (player.current?.sourceId !== 'kugou' && !player.hasKaraokeBacking()) return
    const job = new AbortController()
    controller = job
    busy.value = true
    message.value = '正在检查本地缓存…'
    try {
      await run(ctx, job.signal, cacheOnly, file)
    } catch (error) {
      if (cacheOnly && !job.signal.aborted) message.value = ''
      else if (!job.signal.aborted) {
        message.value =
          error instanceof Error && !(error instanceof DOMException)
            ? error.message
            : '无法读取音频或伴奏，请检查文件授权'
      }
    } finally {
      if (controller === job) busy.value = false
    }
  }

  async function remove() {
    const current = controller
    try {
      await removeBacking(key)
      if (controller === current) clear()
    } catch {
      if (controller === current) message.value = '删除缓存失败，请重试'
    }
  }

  watch(() => player.current, clear, { flush: 'sync' })
  watch(
    () => player.audioReady,
    () => {
      if (player.current?.sourceId !== 'kugou') clear()
    },
    { flush: 'sync' },
  )
  onScopeDispose(clear)
  return { url, busy, message, cached, buffer, generate, remove, clear }
}
