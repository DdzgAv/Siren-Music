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
export class AudioEngine {
  private readonly audio: HTMLAudioElement
  private raf = 0
  private lastTick = 0
  private callbacks: AudioCallbacks = {}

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
    this.audio.addEventListener('play', () => {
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
