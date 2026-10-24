import { defineStore } from 'pinia'
import type { Track } from '@/core/source/types'

export const usePlayerStore = defineStore('player', {
  state: () => ({
    playing: false,
    volume: 0.8,
    progress: 0,
    current: null as Track | null,
  }),

  actions: {
    toggle() {
      this.playing = !this.playing
    },
    setVolume(value: number) {
      this.volume = Math.min(1, Math.max(0, value))
    },
    setCurrent(track: Track) {
      this.current = track
    },
  },
})
