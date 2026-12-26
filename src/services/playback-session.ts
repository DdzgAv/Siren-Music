import { AudioEngine, type AudioCallbacks } from '@/adapters/audio'
import { getSource } from '@/core/source/registry'
import type { Track } from '@/core/source/types'

interface LoadEvents extends AudioCallbacks {
  backingUrl?: string
  ready: () => void
  failed: (message: string) => void
  interrupted: (blocked: boolean) => void
}

/** 每次载入拥有独立的请求、计时器和 Blob。作废后不能再操作下一首的资源。 */
export class PlaybackSession {
  engine?: AudioEngine
  onRecordingEnd?: () => boolean
  private request?: AbortController
  private release?: () => void
  private timer?: ReturnType<typeof setTimeout>

  audio() {
    return (this.engine ??= new AudioEngine())
  }

  private clearDeadline() {
    clearTimeout(this.timer)
    this.timer = undefined
  }

  cancel() {
    this.request?.abort()
    this.request = undefined
    this.clearDeadline()
    this.engine?.reset()
    this.release?.()
    this.release = undefined
  }

  async load(track: Track, volume: () => number, autoplay: boolean, events: LoadEvents) {
    this.cancel()
    this.request = new AbortController()
    const { signal } = this.request
    this.timer = setTimeout(() => {
      if (!signal.aborted) events.failed('加载超时')
    }, 10_000)

    try {
      const source = getSource(track.sourceId)
      if (!source) throw new Error('未注册的音源：' + track.sourceId)
      // 伴奏 URL 由 K 歌页面持有，切回原唱时仍可复用。队列始终保存原曲身份。
      const stream =
        events.backingUrl?.startsWith('blob:') && track.sourceId === 'kugou'
          ? { url: events.backingUrl, revoke: undefined }
          : await source.getStream(track, signal)
      if (signal.aborted) {
        stream.revoke?.()
        return
      }
      this.release = stream.revoke
      const audio = this.audio()
      audio.on({
        ...events,
        ended: () => {
          if (!this.onRecordingEnd?.()) events.ended?.()
        },
        loaded: (duration) => {
          if (!autoplay) this.clearDeadline()
          events.loaded?.(duration)
        },
        playing: () => {
          this.clearDeadline()
          events.playing?.()
        },
        error: () => events.failed('音频加载失败'),
      })
      audio.setVolume(volume())
      audio.load(stream.url)
      if (signal.aborted) return
      events.ready()
      if (autoplay) await this.play(events)
    } catch (error) {
      if (!signal.aborted)
        events.failed(error instanceof Error ? error.message : '无法读取音频文件')
    }
  }

  async play(events: Pick<LoadEvents, 'failed' | 'interrupted'>) {
    const request = this.request
    if (!request) return
    try {
      await this.audio().play()
    } catch (cause) {
      if (request.signal.aborted) return
      if (cause instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(cause.name)) {
        this.clearDeadline()
        events.interrupted(cause.name === 'NotAllowedError')
      } else {
        events.failed('音频播放失败')
      }
    }
  }
}
