import { setGain } from './gain'
import { StemPlayer } from './stem-player'

export interface AudioCallbacks {
  loaded?: (duration: number) => void
  time?: (current: number, duration: number) => void
  ended?: () => void
  error?: () => void
  playing?: () => void
  paused?: () => void
}

/**
 * HTMLAudioElement 的薄封装。
 * 只负责"播放一件事"，不关心队列与业务状态。
 */
interface KaraokeGraph {
  ctx: AudioContext
  source: MediaElementAudioSourceNode | null
  stereo: GainNode
  monitor: GainNode
  input: GainNode
  stem?: StemPlayer
  backing: GainNode
  dry: GainNode
  wet: GainNode
  record: MediaStreamAudioDestinationNode
}

export class AudioEngine {
  private audio: HTMLAudioElement
  private processed: HTMLAudioElement | null = null
  private volume = 0.8
  private revision = 0
  private raf = 0
  private lastTick = 0
  private callbacks: AudioCallbacks = {}
  private followRecording?: (audio: HTMLAudioElement) => void
  private karaoke: KaraokeGraph | null = null

  constructor() {
    this.audio = this.createElement()
  }

  private createElement(): HTMLAudioElement {
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.volume = this.volume

    audio.addEventListener('loadedmetadata', () => {
      if (this.audio !== audio) return
      this.callbacks.loaded?.(this.duration)
    })
    audio.addEventListener('ended', () => {
      if (this.audio !== audio) return
      this.stopLoop()
      this.callbacks.ended?.()
    })
    audio.addEventListener('error', () => {
      if (this.audio !== audio) return
      this.stopLoop()
      this.callbacks.error?.()
    })
    audio.addEventListener('playing', () => {
      if (this.audio !== audio) return
      this.callbacks.playing?.()
      this.startLoop()
    })
    audio.addEventListener('pause', () => {
      if (this.audio !== audio) return
      this.stopLoop()
      this.callbacks.paused?.()
    })
    return audio
  }

  on(callbacks: AudioCallbacks): void {
    this.callbacks = { ...this.callbacks, ...callbacks }
  }

  reset(): void {
    this.revision++
    this.callbacks = {}
    this.setKaraokeAccompaniment(false)
    if (this.audio.src) this.unload(this.audio)
  }

  load(src: string): void {
    this.revision++
    const supported = this.canProcess(src)
    const next = supported
      ? (this.processed ?? this.audio)
      : this.audio === this.processed
        ? this.createElement()
        : this.audio
    if (next !== this.audio) {
      const previous = this.audio
      this.audio = next
      this.unload(previous)
    }
    this.audio.src = src
    this.followRecording?.(this.audio)
    this.attachBacking()
    this.audio.load()
  }

  async play(): Promise<void> {
    const revision = this.revision
    if (this.hasKaraokeBacking() && this.karaoke?.ctx.state !== 'running') {
      await this.karaoke?.ctx.resume()
    }
    if (revision === this.revision) await this.audio.play()
  }

  pause(): void {
    this.audio.pause()
  }

  seek(seconds: number): void {
    if (!Number.isFinite(seconds)) return
    this.audio.currentTime = Math.max(0, seconds)
  }

  setVolume(value: number): void {
    this.volume = Math.min(1, Math.max(0, value))
    if (this.audio !== this.processed) this.audio.volume = this.volume
    if (this.karaoke) this.karaoke.monitor.gain.value = this.volume
  }

  /**
   * 把 audio 元素接入 Web Audio，建立原唱/伴奏两条增益路径。
   * 有分离结果时由 StemPlayer 跟随时间轴播放，否则可用 L-R 声道抵消。
   */
  async prepareKaraoke(): Promise<boolean> {
    try {
      const graph = (this.karaoke ??= this.createKaraokeGraph())
      if (!graph) return false
      await graph.ctx.resume()
      this.attachBacking()
      return this.karaoke === graph && graph.ctx.state === 'running'
    } catch {
      return false
    }
  }

  private createKaraokeGraph(): KaraokeGraph | null {
    if (typeof AudioContext === 'undefined') return null
    const ctx = new AudioContext()
    const dry = ctx.createGain()
    const wet = ctx.createGain()
    const backing = ctx.createGain()
    const record = ctx.createMediaStreamDestination()
    dry.gain.value = 1
    wet.gain.value = 0

    const splitter = ctx.createChannelSplitter(2)
    const invert = ctx.createGain()
    invert.gain.value = -1
    const sum = ctx.createGain()
    // A mono source maps to matching channels so L−R does not pretend to remove its vocals.
    const stereo = ctx.createGain()
    stereo.channelCount = 2
    stereo.channelCountMode = 'explicit'
    stereo.connect(splitter)
    splitter.connect(sum, 0)
    splitter.connect(invert, 1)
    invert.connect(sum)
    sum.connect(wet)
    const input = ctx.createGain()
    dry.connect(input)
    wet.connect(input)
    input.connect(backing)
    // 总音量只影响扬声器和耳机，让干声和伴奏的录制不受播放器静音影响。
    const monitor = ctx.createGain()
    monitor.gain.value = this.volume
    backing.connect(monitor)
    monitor.connect(ctx.destination)
    backing.connect(record)

    return { ctx, source: null, stereo, dry, wet, input, backing, monitor, record }
  }

  private canProcess(src: string): boolean {
    if (!src) return false
    const url = new URL(src, window.location.href)
    return (
      url.protocol === 'blob:' || url.protocol === 'data:' || url.origin === window.location.origin
    )
  }

  private attachBacking(): void {
    const graph = this.karaoke
    if (!graph || graph.source || graph.ctx.state !== 'running' || !this.canProcess(this.audio.src))
      return
    graph.source = graph.ctx.createMediaElementSource(this.audio)
    graph.source.connect(graph.dry)
    graph.source.connect(graph.stereo)
    graph.stem = new StemPlayer(this.audio, graph.input)
    this.audio.volume = 1
    this.processed = this.audio
  }

  hasKaraokeBacking(): boolean {
    return this.processed === this.audio && this.canProcess(this.audio.src)
  }

  setKaraokeBackingVolume(value: number): void {
    const graph = this.karaoke
    if (graph) setGain(graph.backing.gain, value, graph.ctx.currentTime)
  }

  // 录制支路始终跟随同一时间轴。切换监听增益或重新加载关联曲目都不改变录制内容。
  recordingSource(stem?: AudioBuffer) {
    const graph = this.karaoke
    if (!graph) return
    if (!stem) {
      if (this.hasKaraokeBacking() && graph.source) return { node: graph.source, original: true }
      return
    }
    const node = graph.ctx.createGain()
    let player: StemPlayer | undefined
    this.followRecording = (audio) => {
      player?.dispose()
      player = new StemPlayer(audio, node)
      player.set(stem)
    }
    this.followRecording(this.audio)
    return {
      node,
      original: false,
      release: () => {
        player?.dispose()
        this.followRecording = undefined
      },
    }
  }

  getKaraokeInput(): GainNode | undefined {
    return this.karaoke?.input
  }

  setKaraokeAccompaniment(enabled: boolean, stem?: AudioBuffer): void {
    if (!this.karaoke) return
    const { ctx, dry, wet } = this.karaoke
    this.karaoke.stem?.set(enabled ? stem : undefined)
    const now = ctx.currentTime
    if (enabled && stem) {
      setGain(dry.gain, 0, now)
      setGain(wet.gain, 0, now)
    } else {
      dry.gain.setTargetAtTime(enabled ? 0 : 1, now, 0.03)
      wet.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.03)
    }
  }

  getKaraokeContext(): AudioContext | null {
    return this.karaoke?.ctx ?? null
  }

  getKaraokeRecordDestination(): MediaStreamAudioDestinationNode | null {
    return this.karaoke?.record ?? null
  }

  get currentTime(): number {
    return this.audio.currentTime || 0
  }

  get duration(): number {
    return Number.isFinite(this.audio.duration) ? this.audio.duration : 0
  }

  private unload(audio: HTMLAudioElement): void {
    this.stopLoop()
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }

  destroy(): void {
    this.callbacks = {}
    this.unload(this.audio)
    if (this.processed && this.processed !== this.audio) this.unload(this.processed)
    this.processed = null
    if (this.karaoke) {
      this.karaoke.stem?.dispose()
      void this.karaoke.ctx.close()
      this.karaoke = null
    }
  }

  private startLoop(): void {
    cancelAnimationFrame(this.raf)
    this.lastTick = 0
    const tick = (now: number) => {
      if (now - this.lastTick > 100) {
        this.lastTick = now
        this.callbacks.time?.(this.currentTime, this.duration)
      }
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  private stopLoop(): void {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }
}
