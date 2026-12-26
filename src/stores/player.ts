import { defineStore } from 'pinia'
import type { Track } from '@/core/source/types'
import { markRaw } from 'vue'
import { PlaybackSession } from '@/services/playback-session'
import { readTrackLyrics } from '@/services/track-lyrics'
import {
  clearPlayerSnapshot,
  savePlayerSnapshot,
  type PlayerSnapshot,
} from '@/services/player-storage'
import { transition, type PlayerStatus } from '@/core/player/machine'
import {
  buildOrder,
  cycleMode as nextMode,
  MODE_LABELS,
  nextCursor,
  nextSourceIndex,
  prevCursor,
  type PlayMode,
} from '@/core/player/queue'
import { useNotice } from '@/composables/useNotice'
import { parseLrc, type LyricLine } from '@/core/lyrics/parse'

const MAX_FAILURES = 3

export const usePlayerStore = defineStore('player', {
  state: () => ({
    session: markRaw(new PlaybackSession()),
    lyricToken: 0,
    seekTimer: undefined as ReturnType<typeof setTimeout> | undefined,
    persistTimer: undefined as ReturnType<typeof setTimeout> | undefined,
    status: 'idle' as PlayerStatus,
    queue: [] as Track[],
    order: [] as number[],
    cursor: 0,
    current: null as Track | null,
    progress: 0,
    duration: 0,
    volume: 0.8,
    mode: 'sequential' as PlayMode,
    queueOpen: false,
    failures: 0,
    lyrics: [] as LyricLine[],
    seeking: false,
    /** 音频是否已经装载（刷新恢复后为 false） */
    audioReady: false,
    /** 恢复后待 seek 的位置 */
    pendingSeek: 0,
  }),

  getters: {
    index: (state) => state.order[state.cursor] ?? -1,
    isPlaying: (state) => state.status === 'playing',
    modeLabel: (state) => MODE_LABELS[state.mode],
    hasQueue: (state) => state.queue.length > 0,
  },

  actions: {
    invalidateTrack() {
      this.lyricToken++
      this.lyrics = []
      this.audioReady = false
      clearTimeout(this.seekTimer)
      this.seeking = false
    },

    playEvents() {
      return {
        failed: (message: string) => this.handlePlaybackError(message),
        interrupted: (blocked: boolean) => {
          this.status = 'paused'
          if (blocked) useNotice().notify('浏览器拦截了自动播放，点一下播放键继续')
        },
      }
    },

    async playQueue(tracks: Track[], startIndex = 0) {
      if (tracks.length === 0) return
      this.queue = [...tracks]
      this.failures = 0
      const index = Math.min(Math.max(startIndex, 0), tracks.length - 1)
      this.order = buildOrder(tracks.length, this.mode, index)
      this.cursor = Math.max(this.order.indexOf(index), 0)
      await this.loadCurrent(true)
    },

    async playAt(queueIndex: number) {
      const cursor = this.order.indexOf(queueIndex)
      if (cursor === -1) return
      this.cursor = cursor
      await this.loadCurrent(true)
    },

    async loadCurrent(autoplay = true, backingUrl?: string) {
      const track = this.queue[this.index]
      if (!track) {
        this.stop()
        return
      }
      this.invalidateTrack()
      if (track.id !== this.current?.id || track.sourceId !== this.current.sourceId)
        this.pendingSeek = 0
      this.current = track
      this.status = transition(this.status, 'LOAD')
      this.progress = this.pendingSeek
      this.duration = 0
      const lyricToken = this.lyricToken
      await this.session.load(track, () => this.volume, autoplay, {
        backingUrl,
        ...this.playEvents(),
        ready: () => {
          this.audioReady = true
          this.schedulePersist()
          if (lyricToken === this.lyricToken) void this.loadLyrics(track)
        },
        loaded: (duration) => {
          this.duration = duration
          if (!autoplay) this.status = 'paused'
          if (this.pendingSeek > 0) {
            this.progress = Math.min(this.pendingSeek, duration || this.pendingSeek)
            this.session.audio().seek(this.progress)
            this.pendingSeek = 0
          }
        },
        time: (current, duration) => {
          this.progress = current
          if (duration > 0) this.duration = duration
        },
        ended: () => this.handleEnded(),
        playing: () => {
          this.status = transition(this.status, 'PLAY')
          this.failures = 0
        },
        paused: () => {
          if (this.status === 'playing') this.status = transition(this.status, 'PAUSE')
          this.schedulePersist()
        },
      })
    },

    async toggle() {
      if (this.status === 'playing') this.session.audio().pause()
      else if (this.status === 'loading') {
        this.session.cancel()
        this.invalidateTrack()
        this.status = 'paused'
      } else if (this.current && this.audioReady && this.status === 'paused') {
        await this.session.play(this.playEvents())
      } else if (this.queue.length > 0) {
        this.failures = 0
        await this.loadCurrent(true)
      }
    },

    async next(manual = true) {
      if (this.queue.length === 0) return
      const mode = manual && this.mode === 'repeat-one' ? 'repeat-all' : this.mode
      const cursor = nextCursor(this.cursor, this.order.length, mode)

      if (cursor === -1) {
        this.status = 'ended'
        this.progress = this.duration
        this.session.cancel()
        this.audioReady = false
        this.pendingSeek = 0
        this.schedulePersist()
        return
      }

      this.cursor = cursor
      await this.loadCurrent(true)
    },

    async prev() {
      if (this.queue.length === 0) return

      if (this.progress > 3) {
        this.seek(0)
        return
      }

      const mode = this.mode === 'repeat-one' ? 'repeat-all' : this.mode
      const cursor = prevCursor(this.cursor, this.order.length, mode)
      if (cursor === -1) return

      this.cursor = cursor
      await this.loadCurrent(true)
    },

    seek(seconds: number) {
      if (!this.current || !Number.isFinite(seconds)) return
      this.progress = Math.max(0, Math.min(seconds, this.duration || Infinity))
      if (this.audioReady && this.duration > 0) this.session.audio().seek(this.progress)
      else this.pendingSeek = this.progress
      this.seeking = true
      this.schedulePersist()
      clearTimeout(this.seekTimer)
      this.seekTimer = setTimeout(() => {
        this.seeking = false
      }, 600)
    },

    setVolume(value: number) {
      this.volume = Math.min(1, Math.max(0, value))
      this.session.engine?.setVolume(this.volume)
      this.schedulePersist()
    },

    async prepareKaraoke(): Promise<boolean> {
      return this.session.audio().prepareKaraoke()
    },

    setKaraokeAccompaniment(enabled: boolean, stem?: AudioBuffer): void {
      this.session.engine?.setKaraokeAccompaniment(enabled, stem)
    },

    getKaraokeInput() {
      return this.session.engine?.getKaraokeInput()
    },

    getKaraokeContext(): AudioContext | null {
      return this.session.engine?.getKaraokeContext() ?? null
    },

    hasKaraokeBacking(): boolean {
      return this.audioReady && (this.session.engine?.hasKaraokeBacking() ?? false)
    },

    setKaraokeBackingVolume(value: number): void {
      this.session.engine?.setKaraokeBackingVolume(value)
    },

    getKaraokeRecordDestination(): MediaStreamAudioDestinationNode | null {
      return this.session.engine?.getKaraokeRecordDestination() ?? null
    },

    setMode(mode: PlayMode) {
      this.mode = mode
      this.rebuildOrder()
      this.persistNow()
    },

    cycleMode() {
      this.setMode(nextMode(this.mode))
    },

    rebuildOrder() {
      const index = this.index
      this.order = buildOrder(this.queue.length, this.mode, index)
      this.cursor = Math.max(this.order.indexOf(index), 0)
    },

    async removeAt(queueIndex: number) {
      const removedCurrent = queueIndex === this.index
      this.queue = this.queue.filter((_, index) => index !== queueIndex)

      if (this.queue.length === 0) {
        this.stop()
        return
      }

      const currentId = this.current?.id
      const nextIndex = currentId ? this.queue.findIndex((track) => track.id === currentId) : -1

      if (removedCurrent || nextIndex === -1) {
        const start = Math.min(queueIndex, this.queue.length - 1)
        this.order = buildOrder(this.queue.length, this.mode, start)
        this.cursor = Math.max(this.order.indexOf(start), 0)
        await this.loadCurrent(true)
        return
      }

      this.order = buildOrder(this.queue.length, this.mode, nextIndex)
      this.cursor = Math.max(this.order.indexOf(nextIndex), 0)
      this.schedulePersist()
    },

    toggleQueue() {
      this.queueOpen = !this.queueOpen
    },

    async loadLyrics(track: Track) {
      const token = ++this.lyricToken
      this.lyrics = []
      const raw = await readTrackLyrics(track)
      if (token === this.lyricToken && raw) this.lyrics = parseLrc(raw)
    },

    async importLyrics(file: File) {
      const token = ++this.lyricToken
      const text = await file.text()
      if (token !== this.lyricToken) return
      const lines = parseLrc(text)
      this.lyrics = lines
      useNotice().notify(
        lines.length > 0 ? `已导入 ${lines.length} 行歌词` : '这个文件里没有可解析的歌词',
      )
    },

    restore(snapshot: Omit<PlayerSnapshot, 'updatedAt'>) {
      if (snapshot.queue.length === 0) return
      this.session.cancel()
      this.invalidateTrack()
      this.queue = snapshot.queue
      this.mode = snapshot.mode
      this.volume = snapshot.volume
      const index = Math.max(
        this.queue.findIndex((track) => track.id === snapshot.trackId),
        0,
      )
      this.order = buildOrder(this.queue.length, this.mode, index)
      this.cursor = Math.max(this.order.indexOf(index), 0)
      this.current = this.queue[index] ?? null
      this.progress = this.current?.id === snapshot.trackId ? Math.max(0, snapshot.progress) : 0
      this.duration = this.current?.duration ?? 0
      this.pendingSeek = this.progress
      this.audioReady = false
      this.status = 'paused'
    },

    persistNow() {
      clearTimeout(this.persistTimer)
      this.persistTimer = undefined
      if (this.queue.length === 0) {
        clearPlayerSnapshot()
        return
      }
      savePlayerSnapshot({
        queue: this.queue,
        trackId: this.current?.id ?? null,
        progress: this.progress,
        mode: this.mode,
        volume: this.volume,
        updatedAt: Date.now(),
      })
    },

    schedulePersist() {
      clearTimeout(this.persistTimer)
      this.persistTimer = setTimeout(() => {
        this.persistTimer = undefined
        this.persistNow()
      }, 1000)
    },

    handleEnded() {
      if (this.mode === 'repeat-one') {
        this.session.audio().seek(0)
        void this.session.play(this.playEvents())
        return
      }
      void this.next(false)
    },

    handlePlaybackError(message: string) {
      if (this.status === 'error') return

      this.session.cancel()
      this.invalidateTrack()
      this.pendingSeek = 0
      this.failures += 1
      this.status = transition(this.status, 'ERROR')

      if (this.failures >= MAX_FAILURES) {
        useNotice().notify('连续播放失败，已暂停')
        return
      }

      useNotice().notify(message || '播放失败，跳到下一首')
      if (/登录|验证|风控/.test(message)) {
        const index = nextSourceIndex(
          this.order,
          this.cursor,
          this.mode,
          (i) => this.queue[i].sourceId,
        )
        if (index !== -1) void this.playAt(index)
        return
      }
      void this.next(true)
    },

    stop() {
      this.session.cancel()
      this.invalidateTrack()
      clearTimeout(this.persistTimer)
      this.failures = 0
      this.status = 'idle'
      this.current = null
      this.queue = []
      this.order = []
      this.cursor = 0
      this.progress = 0
      this.duration = 0
      this.pendingSeek = 0
      clearPlayerSnapshot()
    },
  },
})
