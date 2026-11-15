import { defineStore } from 'pinia'
import type { Track } from '@/core/source/types'
import { AudioEngine } from '@/adapters/audio'
import { getSource } from '@/core/source/registry'
import { clearPlayerSnapshot, savePlayerSnapshot } from '@/services/player-storage'
import { transition, type PlayerStatus } from '@/core/player/machine'
import {
  buildOrder,
  cycleMode as nextMode,
  MODE_LABELS,
  nextCursor,
  prevCursor,
  type PlayMode,
} from '@/core/player/queue'
import { useNotice } from '@/composables/useNotice'
import { parseLrc, type LyricLine } from '@/core/lyrics/parse'
import { getFileHandle } from '@/sources/local/file-index'

let engine: AudioEngine | null = null
let revokeCurrent: (() => void) | null = null
let loadTimer: ReturnType<typeof setTimeout> | null = null
let seekTimer: ReturnType<typeof setTimeout> | null = null
let lyricToken = 0
let persistTimer: ReturnType<typeof setTimeout> | null = null

const LOAD_TIMEOUT_MS = 10_000
const MAX_FAILURES = 3

export const usePlayerStore = defineStore('player', {
  state: () => ({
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
    ensureEngine(): AudioEngine {
      if (engine) return engine
      engine = new AudioEngine()
      engine.on({
        loaded: (duration) => {
          this.duration = duration
          this.clearLoadTimer()
          if (this.pendingSeek > 0) {
            engine?.seek(this.pendingSeek)
            this.progress = this.pendingSeek
            this.pendingSeek = 0
          }
        },
        time: (current, duration) => {
          this.progress = current
          if (duration > 0) this.duration = duration
        },
        ended: () => this.handleEnded(),
        error: () => this.handlePlaybackError('音频加载失败'),
        playing: () => {
          this.status = transition(this.status, 'PLAY')
          this.failures = 0
          this.clearLoadTimer()
        },
        paused: () => {
          if (this.status === 'playing') this.status = transition(this.status, 'PAUSE')
          this.schedulePersist()
        },
      })
      engine.setVolume(this.volume)
      return engine
    },

    clearLoadTimer() {
      if (loadTimer) {
        clearTimeout(loadTimer)
        loadTimer = null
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

    async loadCurrent(autoplay = true) {
      const track = this.queue[this.index]
      if (!track) {
        this.stop()
        return
      }

      this.current = track
      this.status = transition(this.status, 'LOAD')
      this.progress = this.pendingSeek
      this.duration = 0
      this.audioReady = false
      this.clearLoadTimer()

      loadTimer = setTimeout(() => {
        if (this.status === 'loading') this.handlePlaybackError('加载超时')
      }, LOAD_TIMEOUT_MS)

      try {
        const source = getSource(track.sourceId)
        if (!source) throw new Error(`未注册的音源：${track.sourceId}`)
        const stream = await source.getStream(track)
        revokeCurrent?.()
        revokeCurrent = stream.revoke ?? null

        const audio = this.ensureEngine()
        audio.load(stream.url)
        audio.setVolume(this.volume)
        this.audioReady = true
        this.schedulePersist()
        void this.loadLyrics(track)

        if (autoplay) {
          try {
            await audio.play()
          } catch (error) {
            if (error instanceof DOMException && error.name === 'NotAllowedError') {
              this.status = 'paused'
              useNotice().notify('浏览器拦截了自动播放，点一下播放键继续')
            } else if (error instanceof DOMException && error.name === 'AbortError') {
              // 切歌/暂停打断 play()，属于正常取消，不当作播放失败
              this.status = 'paused'
            } else {
              throw error
            }
          }
        }
      } catch (error) {
        this.handlePlaybackError(error instanceof Error ? error.message : '无法读取音频文件')
      }
    },

    async toggle() {
      if (this.status === 'playing') {
        this.ensureEngine().pause()
        return
      }

      if (this.current && this.audioReady && this.status !== 'error' && this.status !== 'ended') {
        try {
          await this.ensureEngine().play()
          return
        } catch {
          // 落到下面的重新加载
        }
      }

      if (this.queue.length > 0) {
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
        this.ensureEngine().pause()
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
      if (this.status === 'idle') return
      this.ensureEngine().seek(seconds)
      this.progress = seconds
      this.seeking = true
      this.schedulePersist()
      if (seekTimer) clearTimeout(seekTimer)
      seekTimer = setTimeout(() => {
        this.seeking = false
      }, 600)
    },

    setVolume(value: number) {
      this.volume = Math.min(1, Math.max(0, value))
      engine?.setVolume(this.volume)
      this.schedulePersist()
    },

    async prepareKaraoke(): Promise<boolean> {
      return this.ensureEngine().prepareKaraoke()
    },

    setKaraokeAccompaniment(enabled: boolean): void {
      engine?.setKaraokeAccompaniment(enabled)
    },

    getKaraokeContext(): AudioContext | null {
      return engine?.getKaraokeContext() ?? null
    },

    getKaraokeRecordStream(): MediaStream | null {
      return engine?.getKaraokeRecordStream() ?? null
    },

    getKaraokeRecordDestination(): MediaStreamAudioDestinationNode | null {
      return engine?.getKaraokeRecordDestination() ?? null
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
    },

    toggleQueue() {
      this.queueOpen = !this.queueOpen
    },

    async loadLyrics(track: Track) {
      const token = ++lyricToken
      this.lyrics = []

      const base = track.nativeId.replace(/\.[^./\\]+$/, '')
      for (const path of [`${base}.lrc`, `${base}.LRC`]) {
        const handle = getFileHandle(path)
        if (!handle) continue
        try {
          const file = await handle.getFile()
          const text = await file.text()
          if (token !== lyricToken) return
          this.lyrics = parseLrc(text)
          return
        } catch {
          // 试下一个大小写
        }
      }

      // 在线音源：走音源自己的歌词接口
      const source = getSource(track.sourceId)
      if (!source?.getLyrics) return

      try {
        const raw = await source.getLyrics(track)
        if (token !== lyricToken) return
        if (raw) this.lyrics = parseLrc(raw)
      } catch {
        // 没有歌词就保持空
      }
    },

    async importLyrics(file: File) {
      const text = await file.text()
      const lines = parseLrc(text)
      this.lyrics = lines
      useNotice().notify(
        lines.length > 0 ? `已导入 ${lines.length} 行歌词` : '这个文件里没有可解析的歌词',
      )
    },

    restore(snapshot: {
      queue: Track[]
      trackId: string | null
      progress: number
      mode: PlayMode
      volume: number
    }) {
      if (snapshot.queue.length === 0) return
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
      this.progress = Math.max(0, snapshot.progress)
      this.duration = this.current?.duration ?? 0
      this.pendingSeek = this.progress
      this.audioReady = false
      this.status = 'paused'
    },

    persistNow() {
      if (persistTimer) {
        clearTimeout(persistTimer)
        persistTimer = null
      }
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
      if (persistTimer) clearTimeout(persistTimer)
      persistTimer = setTimeout(() => {
        persistTimer = null
        this.persistNow()
      }, 1000)
    },

    handleEnded() {
      if (this.mode === 'repeat-one') {
        const audio = this.ensureEngine()
        audio.seek(0)
        void audio.play()
        return
      }
      void this.next(false)
    },

    handlePlaybackError(message: string) {
      if (this.status === 'error') return

      // 登录/风控类错误：整批歌都会失败，跳过没有意义
      if (/登录|验证|风控/.test(message)) {
        this.clearLoadTimer()
        this.status = transition(this.status, 'ERROR')
        engine?.pause()
        useNotice().notify(message)
        return
      }

      this.clearLoadTimer()
      this.failures += 1
      this.status = transition(this.status, 'ERROR')
      engine?.pause()

      if (this.failures >= MAX_FAILURES) {
        useNotice().notify('连续播放失败，已暂停')
        return
      }

      useNotice().notify(message || '播放失败，跳到下一首')
      void this.next(true)
    },

    stop() {
      this.clearLoadTimer()
      engine?.pause()
      revokeCurrent?.()
      revokeCurrent = null
      this.status = 'idle'
      this.current = null
      this.queue = []
      this.order = []
      this.cursor = 0
      this.progress = 0
      this.duration = 0
      this.lyrics = []
      this.audioReady = false
      this.pendingSeek = 0
      clearPlayerSnapshot()
    },
  },
})
