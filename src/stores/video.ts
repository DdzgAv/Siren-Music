import { defineStore } from 'pinia'
import type { VideoSegment } from '@/core/player/video'

export interface VideoBinding {
  fileName: string
  segments: VideoSegment[]
  enabled: boolean
}

const STORAGE_KEY = 'wmp:video:v1'

function loadBindings(): Record<string, VideoBinding> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const data = JSON.parse(raw) as Record<string, VideoBinding>
    return typeof data === 'object' && data !== null ? data : {}
  } catch {
    return {}
  }
}

function saveBindings(bindings: Record<string, VideoBinding>): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings))
  } catch {
    // 配额不足时忽略
  }
}

function releaseVideoUrl(urls: Record<string, string>, trackId: string) {
  const url = urls[trackId]
  if (url) URL.revokeObjectURL(url)
  delete urls[trackId]
}

export const useVideoStore = defineStore('video', {
  state: () => ({
    bindings: loadBindings(),
    /** 视频文件不能持久化，object URL 只存在本次会话 */
    urls: {} as Record<string, string>,
    dialogOpen: false,
  }),

  getters: {
    getBinding: (state) => (trackId: string) => state.bindings[trackId],
  },

  actions: {
    persist() {
      saveBindings(this.bindings)
    },

    openDialog() {
      this.dialogOpen = true
    },

    closeDialog() {
      this.dialogOpen = false
    },

    urlFor(trackId: string): string | undefined {
      return this.urls[trackId]
    },

    hasVideo(trackId: string) {
      return Boolean(this.urls[trackId])
    },

    releaseVideo(trackId: string) {
      releaseVideoUrl(this.urls, trackId)
    },

    attachVideo(trackId: string, file: File) {
      const url = URL.createObjectURL(file)
      this.releaseVideo(trackId)
      this.urls[trackId] = url

      const existing = this.bindings[trackId]
      this.bindings[trackId] = {
        fileName: file.name,
        segments: existing?.enabled && existing.fileName === file.name ? existing.segments : [],
        enabled: true,
      }
      this.persist()
    },

    addSegment(trackId: string, segment: VideoSegment) {
      const binding = this.bindings[trackId]
      if (!binding || !this.hasVideo(trackId)) return
      binding.enabled = true
      binding.segments = [
        ...binding.segments.filter((item) => item.start !== segment.start),
        segment,
      ].sort((a, b) => a.start - b.start)
      this.persist()
    },

    removeSegment(trackId: string, index: number) {
      const binding = this.bindings[trackId]
      if (!binding) return
      binding.segments = binding.segments.filter((_, i) => i !== index)
      this.persist()
    },

    setEnabled(trackId: string, enabled: boolean) {
      const binding = this.bindings[trackId]
      if (!binding || (enabled && !this.hasVideo(trackId))) return
      if (!enabled) this.releaseVideo(trackId)
      binding.enabled = enabled
      this.persist()
    },

    clearVideo(trackId: string) {
      this.releaseVideo(trackId)
      delete this.bindings[trackId]
      this.persist()
    },
  },
})
