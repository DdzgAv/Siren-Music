import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { KaraokeTake } from '@/services/karaoke-take'
import { AudioEngine } from '@/adapters/audio'
import { connectLiveBacking, shareAudioTab } from '@/adapters/audio/shared-tab'
import { usePlayerStore } from '@/stores/player'
import { getFileHandle } from '@/sources/local/file-index'
import { fileKey } from '@/sources/local/origins'
import { useKaraokeMicrophone } from './useKaraokeMicrophone'
import { useKaraokeRecording } from './useKaraokeRecording'

export function useSharedKaraoke(onSubmit?: (take: KaraokeTake) => void) {
  const player = usePlayerStore()
  // 独立混音总线避免主播放器或上一次 K 歌的音频进入共享录音。
  const bus = new AudioEngine()
  bus.setVolume(1)
  const mic = reactive(useKaraokeMicrophone(() => bus.prepareKaraoke(), bus))
  const capture = reactive(useKaraokeRecording(onSubmit))
  const title = ref('')
  const error = ref('')
  const pending = ref(false)
  const active = ref(false)
  const opened = ref(false)
  const playing = ref(false)
  const ai = ref(false)
  const position = ref(0)
  const duration = ref(0)
  const strength = ref(0.95)
  const volume = ref(0.85)
  const currentLocal = computed(() =>
    player.current?.sourceId === 'local' ? player.current : null,
  )
  let original: File | undefined
  let originalUrl = ''
  let tab: Window | null = null
  let id = ''
  let job: AbortController | undefined
  let graph: ReturnType<typeof connectLiveBacking> | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  function send(type: string, extra: Record<string, unknown> = {}) {
    tab?.postMessage({ type, id, ...extra }, location.origin)
  }

  // 预处理时共享页始终播放 AI 伴奏。原文件只接到耳机，跟随音源页的时钟。
  function syncOriginal() {
    if (!originalUrl || !graph) return
    const listen = !strength.value && playing.value
    graph.monitor(!listen)
    if (!listen) return bus.pause()
    if (Math.abs(bus.currentTime - position.value) > 0.1) bus.seek(position.value)
    void bus.play().catch(() => {
      if (playing.value && originalUrl && !strength.value) {
        strength.value = 1
        error.value = '原唱播放失败，已切回伴奏'
      }
    })
  }

  function stop() {
    job?.abort()
    job = undefined
    if (capture.active) void capture.finish()
    if (active.value) mic.stopMic()
    if (originalUrl) {
      bus.reset()
      URL.revokeObjectURL(originalUrl)
      originalUrl = ''
    }
    graph?.close()
    graph = undefined
    pending.value = active.value = playing.value = false
    send('stop')
  }

  function disposeTab() {
    clearInterval(timer)
    stop()
    send('close')
    tab = null
    id = ''
    opened.value = false
    title.value = ''
    original = undefined
    position.value = duration.value = 0
  }

  function open() {
    if (active.value || pending.value) return
    disposeTab()
    error.value = ''
    if (!window.isSecureContext || !navigator.mediaDevices?.getDisplayMedia || !crypto.randomUUID) {
      error.value = '请通过 HTTPS 或 localhost 使用桌面版 Chrome 或 Edge'
      return
    }
    id = crypto.randomUUID()
    tab = window.open('/karaoke/source#' + id, '_blank')
    if (!tab) {
      error.value = '请允许本站打开音源标签页后重试'
      return
    }
    opened.value = true
    timer = setInterval(() => {
      if (tab?.closed) disposeTab()
    }, 500)
  }

  async function useLocal() {
    const song = currentLocal.value
    const owner = tab
    if (!owner || !song || active.value || pending.value) return
    try {
      const file = await getFileHandle(fileKey(song))?.getFile()
      if (!file) throw new Error()
      if (owner === tab) send('file', { file })
    } catch {
      error.value = '曲库文件无法读取，请到音源页选择已授权音频'
    }
  }

  function message(event: MessageEvent) {
    if (!tab || event.source !== tab || event.origin !== location.origin || event.data?.id !== id)
      return
    const data = event.data
    if (data.type === 'open') {
      error.value = ''
      return
    }
    if (data.type === 'closed') {
      disposeTab()
      return
    }
    if (data.type === 'loading' || data.type === 'invalid') {
      stop()
      title.value = ''
      original = undefined
      return
    }
    if (data.type === 'ready') {
      title.value = data.title
      ai.value = data.ai
      original = data.original instanceof File ? data.original : undefined
      strength.value = ai.value ? 1 : 0.95
      error.value = ''
    }
    if (data.type === 'blocked') {
      if (capture.active) void capture.finish()
      error.value = '未能播放，请去音源页点击播放后再录音'
    }
    if (data.type === 'time' || data.type === 'ready' || data.type === 'ended') {
      playing.value = active.value && data.playing
      if (playing.value) error.value = ''
      position.value = data.position
      duration.value = Number.isFinite(data.duration) ? data.duration : 0
      syncOriginal()
      if (data.type === 'ended' && capture.active) void capture.submit()
    }
  }

  async function start() {
    if (!title.value || pending.value || active.value) return
    const owner = (job = new AbortController())
    error.value = ''
    pending.value = true
    try {
      const ready = bus.prepareKaraoke()
      const stream = await shareAudioTab(id, owner.signal, () => {
        stop()
        error.value = '共享已结束，已停止采集'
      })
      if (!(await ready)) throw new Error('无法启动混音，请重试')
      owner.signal.throwIfAborted()
      const ctx = bus.getKaraokeContext()
      const input = bus.getKaraokeInput()
      if (!ctx || !input) throw new Error('浏览器未能创建混音通道')
      graph = connectLiveBacking(ctx, stream, input)
      if (ai.value && original) {
        originalUrl = URL.createObjectURL(original)
        bus.load(originalUrl)
      }
      graph.strength(ai.value ? 0 : strength.value)
      bus.setKaraokeBackingVolume(volume.value)
      active.value = true
      send('connect')
    } catch (e) {
      if (!owner.signal.aborted) {
        stop()
        error.value =
          e instanceof DOMException
            ? '未能共享，请检查标签页和浏览器权限后重试'
            : e instanceof Error
              ? e.message
              : '共享失败'
      }
    } finally {
      if (owner === job) pending.value = false
    }
  }

  function record() {
    if (capture.active) return
    const dest = bus.getKaraokeRecordDestination()
    if (!active.value || !mic.micEnabled || !dest || capture.preview?.unsaved) return
    const track = {
      id,
      sourceId: 'shared',
      nativeId: id,
      title: title.value,
      artist: '共享伴唱',
      duration: duration.value,
      album: '',
      format: 'mix',
    }
    const voice = mic.getDryInput()
    if (onSubmit && voice && graph) {
      capture.start(dest.stream, track, 'mix', {
        voice,
        backing: graph.reference,
        original: !ai.value,
        levels: () => ({
          voice: mic.vocalVolume,
          backing: volume.value,
          reverb: mic.reverbAmount,
          delay: mic.delayAmount,
        }),
      })
    } else capture.start(dest.stream, track, 'mix')
    if (capture.active && !playing.value) send('play')
  }

  function submit() {
    if (!capture.active) return
    void capture.submit()
    send('pause')
  }

  function reset() {
    mic.resetEffects()
    strength.value = 0.95
    volume.value = 0.85
  }

  watch(volume, (v) => bus.setKaraokeBackingVolume(v))
  watch(strength, (v) => {
    graph?.strength(ai.value ? 0 : v)
    syncOriginal()
  })
  watch(
    () => mic.micEnabled,
    (enabled) => {
      if (!enabled) void capture.finish()
    },
  )
  function pauseMain() {
    if (player.isPlaying || player.status === 'loading') void player.toggle()
  }
  watch(() => player.status, pauseMain)
  function close() {
    disposeTab()
    mic.stopMic()
  }
  onMounted(() => {
    pauseMain()
    window.addEventListener('message', message)
    window.addEventListener('pagehide', close)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('message', message)
    window.removeEventListener('pagehide', close)
    close()
    capture.dispose()
    bus.destroy()
  })
  return {
    mic,
    capture,
    title,
    error,
    active,
    pending,
    opened,
    playing,
    ai,
    position,
    duration,
    strength,
    volume,
    currentLocal,
    open,
    useLocal,
    start,
    stop,
    record,
    submit,
    send,
    reset,
    focus: () => tab?.focus(),
  }
}
