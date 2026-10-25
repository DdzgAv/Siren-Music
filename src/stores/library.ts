import { defineStore } from 'pinia'
import type { Track } from '@/core/source/types'

export type LibraryStatus = 'idle' | 'scanning' | 'ready'

export interface ScanProgress {
  total: number
  parsed: number
  current: string
}

export const useLibraryStore = defineStore('library', {
  state: () => ({
    tracks: [] as Track[],
    folders: [] as string[],
    status: 'idle' as LibraryStatus,
    progress: { total: 0, parsed: 0, current: '' } as ScanProgress,
    /** 从缓存恢复后，需要用户重新授权文件夹才能播放 */
    needsAccess: false,
  }),

  getters: {
    trackCount: (state) => state.tracks.length,
    albumCount: (state) => new Set(state.tracks.map((track) => track.album)).size,
    artistCount: (state) => new Set(state.tracks.map((track) => track.artist)).size,
  },

  actions: {
    beginScan() {
      this.status = 'scanning'
      this.progress = { total: 0, parsed: 0, current: '' }
    },
    updateScan(progress: ScanProgress) {
      this.progress = progress
    },
    setTracks(tracks: Track[]) {
      this.revokeCovers()
      this.tracks = tracks
      this.status = 'ready'
    },
    /**
     * 追加导入：按 track.id 合并，重复文件更新元数据而不是重复出现。
     * 返回新增数量。
     */
    addTracks(incoming: Track[]): number {
      const before = this.tracks.length
      const map = new Map(this.tracks.map((track) => [track.id, track]))

      for (const track of incoming) {
        const existing = map.get(track.id)
        if (existing?.coverUrl && existing.coverUrl !== track.coverUrl) {
          URL.revokeObjectURL(existing.coverUrl)
        }
        map.set(track.id, track)
      }

      this.tracks = [...map.values()]
      this.status = 'ready'
      this.progress = { total: this.tracks.length, parsed: this.tracks.length, current: '' }
      return this.tracks.length - before
    },
    setStatus(status: LibraryStatus) {
      this.status = status
    },
    setRestored(tracks: Track[], needsAccess = true) {
      this.tracks = tracks
      this.status = 'ready'
      this.needsAccess = needsAccess
    },
    setNeedsAccess(value: boolean) {
      this.needsAccess = value
    },
    removeTrack(id: string) {
      this.tracks = this.tracks.filter((track) => track.id !== id)
    },
    applyCovers(covers: Map<string, string>) {
      this.tracks = this.tracks.map((track) => {
        const coverUrl = covers.get(track.id)
        return coverUrl ? { ...track, coverUrl } : track
      })
    },
    addFolder(name: string) {
      if (!this.folders.includes(name)) this.folders.push(name)
    },
    revokeCovers() {
      for (const track of this.tracks) {
        if (track.coverUrl) URL.revokeObjectURL(track.coverUrl)
      }
    },
  },
})
