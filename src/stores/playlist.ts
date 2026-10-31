import { defineStore } from 'pinia'
import type { Track } from '@/core/source/types'

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
  /** 合并后的占位字符 */
  symbol?: string
  /** 自定义封面（data URL） */
  coverUrl?: string
  /** 整个歌单收藏 */
  favorite?: boolean
}

interface PersistedState {
  playlists: Playlist[]
  favorites: string[]
  favoriteTracks: Record<string, Track>
  trackCache: Record<string, Track>
}

const STORAGE_KEY = 'wmp:playlists:v1'

function loadState(): PersistedState {
  if (typeof localStorage === 'undefined') return { playlists: [], favorites: [], favoriteTracks: {}, trackCache: {} }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { playlists: [], favorites: [], favoriteTracks: {}, trackCache: {} }
    const data = JSON.parse(raw) as Partial<PersistedState>
    return {
      playlists: Array.isArray(data.playlists) ? data.playlists : [],
      favorites: Array.isArray(data.favorites) ? data.favorites : [],
      favoriteTracks:
        data.favoriteTracks && typeof data.favoriteTracks === 'object' ? data.favoriteTracks : {},
      trackCache:
        data.trackCache && typeof data.trackCache === 'object' ? data.trackCache : {},
    }
  } catch {
    return { playlists: [], favorites: [], favoriteTracks: {}, trackCache: {} }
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
    favoritePlaylists: (state) => state.playlists.filter((item) => item.favorite),
  },

  actions: {
    persist() {
      saveState({
        playlists: this.playlists,
        favorites: this.favorites,
        favoriteTracks: this.favoriteTracks,
        trackCache: this.trackCache,
      })
    },

    createPlaylist(name: string, trackIds: string[] = []): string | null {
      const trimmed = name.trim()
      if (!trimmed) return null
      const id = `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
      this.playlists.push({ id, name: trimmed, trackIds: [...new Set(trackIds)] })
      this.persist()
      return id
    },

    rememberTracks(tracks: Track[]) {
      for (const track of tracks) {
        this.trackCache[track.id] = {
          ...track,
          coverUrl: track.coverUrl?.startsWith('blob:') ? undefined : track.coverUrl,
        }
      }
      this.persist()
    },

    mergeTracks(trackIds: string[], tracks: Track[] = []): string {
      if (tracks.length) this.rememberTracks(tracks)
      const unique = [...new Set(trackIds)]
      const id = `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
      this.playlists.push({
        id,
        name: `合辑 ${this.playlists.length + 1}`,
        trackIds: unique,
        symbol: '合',
        favorite: false,
      })
      this.persist()
      return id
    },

    updatePlaylist(
      id: string,
      patch: Partial<Pick<Playlist, 'name' | 'symbol' | 'coverUrl' | 'favorite'>>,
    ) {
      const target = this.playlists.find((item) => item.id === id)
      if (!target) return
      if (patch.name !== undefined) {
        const name = patch.name.trim()
        if (name) target.name = name
      }
      if (patch.symbol !== undefined) target.symbol = patch.symbol.slice(0, 2)
      if (patch.coverUrl !== undefined) target.coverUrl = patch.coverUrl
      if (patch.favorite !== undefined) target.favorite = patch.favorite
      this.persist()
    },

    togglePlaylistFavorite(id: string) {
      const target = this.playlists.find((item) => item.id === id)
      if (!target) return
      target.favorite = !target.favorite
      this.persist()
    },

    removePlaylist(id: string) {
      this.playlists = this.playlists.filter((item) => item.id !== id)
      this.persist()
    },

    renamePlaylist(id: string, name: string) {
      this.updatePlaylist(id, { name })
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

    toggleFavorite(track: Track | string) {
      const trackId = typeof track === 'string' ? track : track.id
      const index = this.favorites.indexOf(trackId)
      if (index >= 0) {
        this.favorites.splice(index, 1)
        delete this.favoriteTracks[trackId]
      } else {
        this.favorites.push(trackId)
        if (typeof track !== 'string') {
          this.favoriteTracks[trackId] = {
            ...track,
            coverUrl: track.coverUrl?.startsWith('blob:') ? undefined : track.coverUrl,
          }
        }
      }
      this.persist()
    },
  },
})
