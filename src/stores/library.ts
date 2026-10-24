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
  }),

  getters: {
    trackCount: (state) => state.tracks.length,
    albumCount: (state) => new Set(state.tracks.map((track) => track.album)).size,
    artistCount: (state) => new Set(state.tracks.map((track) => track.artist)).size,
  },

  actions: {
    beginScan() {
      this.revokeCovers()
      this.tracks = []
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
    setStatus(status: LibraryStatus) {
      this.status = status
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
