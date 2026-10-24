import { defineStore } from 'pinia'
import type { Track } from '@/core/source/types'

export type LibraryStatus = 'idle' | 'scanning' | 'ready'

export const useLibraryStore = defineStore('library', {
  state: () => ({
    tracks: [] as Track[],
    folders: [] as string[],
    status: 'idle' as LibraryStatus,
  }),

  getters: {
    trackCount: (state) => state.tracks.length,
    albumCount: (state) => new Set(state.tracks.map((track) => track.album)).size,
    artistCount: (state) => new Set(state.tracks.map((track) => track.artist)).size,
  },

  actions: {
    setTracks(tracks: Track[]) {
      this.tracks = tracks
      this.status = 'ready'
    },
    setStatus(status: LibraryStatus) {
      this.status = status
    },
    addFolder(name: string) {
      if (!this.folders.includes(name)) this.folders.push(name)
    },
  },
})
