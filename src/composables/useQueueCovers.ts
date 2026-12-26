import { watch } from 'vue'
import { getSource } from '@/core/source/registry'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { usePlaylistStore } from '@/stores/playlist'

export function useQueueCovers() {
  const library = useLibraryStore()
  const player = usePlayerStore()
  const playlist = usePlaylistStore()

  // 曲库恢复、重新授权补图、从收藏重新建队列都可能先后发生。
  watch([() => library.tracks, () => player.queue], ([tracks, queue]) => {
    if (!tracks.length || !queue.some((track) => track.sourceId === 'local')) return
    const covers = new Map<string, string>()
    for (const track of tracks) {
      if (track.sourceId === 'local' && track.coverUrl) covers.set(track.id, track.coverUrl)
    }
    for (const track of queue) {
      if (track.sourceId !== 'local') continue
      const cover = covers.get(track.id)
      if (cover) track.coverUrl = cover
    }
  })

  watch(
    () => player.queue,
    async (queue, _, onCleanup) => {
      const missing = queue.filter((track) => track.sourceId === 'kugou' && !track.coverUrl)
      if (!missing.length) return
      let cancelled = false
      onCleanup(() => {
        cancelled = true
      })
      for (const track of missing) {
        const cached = [playlist.trackCache[track.id], playlist.favoriteTracks[track.id]].find(
          (item) => item?.sourceId === 'kugou' && item.coverUrl,
        )
        if (cached) track.coverUrl = cached.coverUrl
      }

      // 旧快照已丢失图片地址。优先查当前歌曲，单次搜索可补齐同批多个版本。
      const source = getSource('kugou')
      if (!source?.search) return
      const searched = new Set<string>()
      const current = missing.findIndex((track) => track === player.current)
      if (current > 0) missing.unshift(...missing.splice(current, 1))
      for (const track of missing) {
        if (track.coverUrl || !track.title || searched.has(track.title)) continue
        searched.add(track.title)
        const results = await source.search(track.title).catch(() => null)
        if (cancelled || !results) return
        const covers = new Map<string, string>()
        for (const result of results) {
          if (result.coverUrl) covers.set(result.id.toLowerCase(), result.coverUrl)
        }
        for (const item of missing) {
          const cover = covers.get(item.id.toLowerCase())
          if (!item.coverUrl && cover) item.coverUrl = cover
        }
      }
    },
  )
}
