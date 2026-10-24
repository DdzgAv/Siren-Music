import { defineStore } from 'pinia'

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
}

interface PersistedState {
  playlists: Playlist[]
  favorites: string[]
}

const STORAGE_KEY = 'wmp:playlists:v1'

function loadState(): PersistedState {
  if (typeof localStorage === 'undefined') return { playlists: [], favorites: [] }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { playlists: [], favorites: [] }
    const data = JSON.parse(raw) as Partial<PersistedState>
    return {
      playlists: Array.isArray(data.playlists) ? data.playlists : [],
      favorites: Array.isArray(data.favorites) ? data.favorites : [],
    }
  } catch {
    return { playlists: [], favorites: [] }
  }
}

function saveState(state: PersistedState): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // 配额满或隐私模式：不影响当前会话
  }
}

export const usePlaylistStore = defineStore('playlist', {
  state: () => loadState(),

  getters: {
    favoriteCount: (state) => state.favorites.length,
    playlistCount: (state) => state.playlists.length,
    isFavorite: (state) => (trackId: string) => state.favorites.includes(trackId),
    getPlaylist: (state) => (id: string) => state.playlists.find((item) => item.id === id),
  },

  actions: {
    persist() {
      saveState({ playlists: this.playlists, favorites: this.favorites })
    },

    createPlaylist(name: string): string | null {
      const trimmed = name.trim()
      if (!trimmed) return null
      const id = `pl_${Date.now().toString(36)}`
      this.playlists.push({ id, name: trimmed, trackIds: [] })
      this.persist()
      return id
    },

    removePlaylist(id: string) {
      this.playlists = this.playlists.filter((item) => item.id !== id)
      this.persist()
    },

    renamePlaylist(id: string, name: string) {
      const trimmed = name.trim()
      const target = this.playlists.find((item) => item.id === id)
      if (!target || !trimmed) return
      target.name = trimmed
      this.persist()
    },

    addTracks(id: string, trackIds: string[]) {
      const target = this.playlists.find((item) => item.id === id)
      if (!target) return
      const merged = new Set(target.trackIds)
      for (const trackId of trackIds) merged.add(trackId)
      target.trackIds = [...merged]
      this.persist()
    },

    removeTrack(id: string, trackId: string) {
      const target = this.playlists.find((item) => item.id === id)
      if (!target) return
      target.trackIds = target.trackIds.filter((item) => item !== trackId)
      this.persist()
    },

    toggleFavorite(trackId: string) {
      const index = this.favorites.indexOf(trackId)
      if (index >= 0) this.favorites.splice(index, 1)
      else this.favorites.push(trackId)
      this.persist()
    },
  },
})
