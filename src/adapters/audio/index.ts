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
  source: MediaElementAudioSourceNode
  dry: GainNode
  wet: GainNode
  record: MediaStreamAudioDestinationNode
}

export class AudioEngine {
  private readonly audio: HTMLAudioElement
  private raf = 0
  private lastTick = 0
  private callbacks: AudioCallbacks = {}
  private karaoke: KaraokeGraph | null = null

  constructor() {
    this.audio = new Audio()
    this.audio.preload = 'metadata'

    this.audio.addEventListener('loadedmetadata', () => {
      this.callbacks.loaded?.(this.duration)
    })
    this.audio.addEventListener('ended', () => {
      this.stopLoop()
      this.callbacks.ended?.()
    })
    this.audio.addEventListener('error', () => {
      this.stopLoop()
      this.callbacks.error?.()
    })
    this.audio.addEventListener('playing', () => {
      this.callbacks.playing?.()
      this.startLoop()
    })
    this.audio.addEventListener('pause', () => {
      this.stopLoop()
      this.callbacks.paused?.()
    })
  }

  on(callbacks: AudioCallbacks): void {
    this.callbacks = { ...this.callbacks, ...callbacks }
  }

  reset(): void {
    this.callbacks = {}
    if (!this.audio.src) return
    this.stopLoop()
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()
  }

  load(src: string): void {
    this.audio.src = src
    this.audio.load()
  }

  async play(): Promise<void> {
    await this.audio.play()
  }

  pause(): void {
    this.audio.pause()
  }

  seek(seconds: number): void {
    if (!Number.isFinite(seconds)) return
    this.audio.currentTime = Math.max(0, seconds)
  }

  setVolume(value: number): void {
    this.audio.volume = Math.min(1, Math.max(0, value))
  }

  /**
   * 把 audio 元素接入 Web Audio，建立原唱/伴奏两条增益路径。
   * 伴奏通过 L-R 中置声道抵消实现，不改变原音频文件。
   */
  async prepareKaraoke(): Promise<boolean> {
    if (this.karaoke) {
      await this.karaoke.ctx.resume()
      return true
    }

    try {
      const Ctor = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return false
      const ctx = new Ctor()
      const source = ctx.createMediaElementSource(this.audio)
      const dry = ctx.createGain()
      const wet = ctx.createGain()
      const record = ctx.createMediaStreamDestination()
      dry.gain.value = 1
      wet.gain.value = 0

      // 左声道 + (-右声道)，去掉居中人声；输出单声道后由 Web Audio 上混到双声道。
      const splitter = ctx.createChannelSplitter(2)
      const invert = ctx.createGain()
      invert.gain.value = -1
      const sum = ctx.createGain()
      source.connect(dry)
      source.connect(splitter)
      splitter.connect(sum, 0)
      splitter.connect(invert, 1)
      invert.connect(sum)
      sum.connect(wet)

      dry.connect(ctx.destination)
      wet.connect(ctx.destination)
      dry.connect(record)
      wet.connect(record)

      this.karaoke = { ctx, source, dry, wet, record }
      await ctx.resume()
      return true
    } catch {
      return false
    }
  }

  setKaraokeAccompaniment(enabled: boolean): void {
    if (!this.karaoke) return
    const { ctx, dry, wet } = this.karaoke
    const now = ctx.currentTime
    dry.gain.cancelScheduledValues(now)
    wet.gain.cancelScheduledValues(now)
    dry.gain.setTargetAtTime(enabled ? 0 : 1, now, 0.03)
    wet.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.03)
  }

  getKaraokeContext(): AudioContext | null {
    return this.karaoke?.ctx ?? null
  }

  getKaraokeRecordStream(): MediaStream | null {
    return this.karaoke?.record.stream ?? null
  }

  getKaraokeRecordDestination(): MediaStreamAudioDestinationNode | null {
    return this.karaoke?.record ?? null
  }

  karaokeReady(): boolean {
    return this.karaoke !== null
  }

  get currentTime(): number {
    return this.audio.currentTime || 0
  }

  get duration(): number {
    return Number.isFinite(this.audio.duration) ? this.audio.duration : 0
  }

  destroy(): void {
    this.stopLoop()
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()
    if (this.karaoke) {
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
