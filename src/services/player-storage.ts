import type { Track } from '@/core/source/types'
import type { PlayMode } from '@/core/player/queue'

export interface PlayerSnapshot {
  queue: Track[]
  trackId: string | null
  progress: number
  mode: PlayMode
  volume: number
  updatedAt: number
}

const STORAGE_KEY = 'wmp:player:v1'

export function savePlayerSnapshot(snapshot: PlayerSnapshot): void {
  if (typeof localStorage === 'undefined') return
  try {
    const safe: PlayerSnapshot = {
      ...snapshot,
      queue: snapshot.queue.map((track) => ({
        ...track,
        // 本地缩略图由 IndexedDB 保存。酷狗只有在线图片地址，须随队列恢复。
        coverUrl:
          track.sourceId === 'kugou' && /^https?:\/\//i.test(track.coverUrl ?? '')
            ? track.coverUrl
            : undefined,
      })),
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(safe))
  } catch {
    // 配额不足时忽略
  }
}

export function loadPlayerSnapshot(): PlayerSnapshot | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<PlayerSnapshot>
    if (!Array.isArray(data.queue) || data.queue.length === 0) return null
    return {
      queue: data.queue,
      trackId: typeof data.trackId === 'string' ? data.trackId : null,
      progress: Number(data.progress) || 0,
      mode: data.mode ?? 'sequential',
      volume: typeof data.volume === 'number' ? data.volume : 0.8,
      updatedAt: Number(data.updatedAt) || 0,
    }
  } catch {
    return null
  }
}

export function clearPlayerSnapshot(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // 忽略
  }
}
