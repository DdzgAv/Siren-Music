import { onScopeDispose, ref, shallowRef, watch } from 'vue'
import { usePlayerStore } from '@/stores/player'
import { getSeparationInput, separateBacking } from '@/services/demucs'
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

  async function run(ctx: AudioContext, signal: AbortSignal) {
    const track = player.current
    if (!track || track.sourceId !== 'local') return
    const input = await getSeparationInput(track)
    signal.throwIfAborted()
    key = input.key
    let blob = await loadBacking(key).catch(() => undefined)
    signal.throwIfAborted()
    cached.value = Boolean(blob)
    if (!blob) {
      message.value = 'Demucs 正在本机分离，可能需要几分钟…'
      blob = await separateBacking(input.file, signal)
      signal.throwIfAborted()
    }
    message.value = '正在加载伴奏…'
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
    message.value = cached.value ? '伴奏已保存在此浏览器' : '本地缓存失败，请下载伴奏'
  }

  async function generate() {
    const ctx = player.getKaraokeContext()
    if (!ctx || busy.value || !player.hasKaraokeBacking()) return
    const job = new AbortController()
    controller = job
    busy.value = true
    message.value = '正在检查本地缓存…'
    try {
      await run(ctx, job.signal)
    } catch (error) {
      if (!job.signal.aborted) {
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

  watch(() => [player.current, player.audioReady], clear, { flush: 'sync' })
  onScopeDispose(clear)
  return { url, busy, message, cached, buffer, generate, remove, clear }
}
