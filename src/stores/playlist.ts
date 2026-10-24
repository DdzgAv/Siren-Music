import { defineStore } from 'pinia'

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
}

export const usePlaylistStore = defineStore('playlist', {
  state: () => ({
    playlists: [] as Playlist[],
    favorites: [] as string[],
  }),

  getters: {
    favoriteCount: (state) => state.favorites.length,
  },

  actions: {
    createPlaylist(name: string) {
      const id = `pl_${Date.now().toString(36)}`
      this.playlists.push({ id, name, trackIds: [] })
      return id
    },
  },
})
