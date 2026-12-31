import type { MusicSource, Track } from '@/core/source/types'
import { runScript, type ScriptSource } from '@/adapters/lx'
import { kugouSource } from '../http'

export function lxSource(script: ScriptSource): MusicSource {
  const map = (t: Track): Track => ({ ...t, id: script.id + ':' + t.nativeId, sourceId: script.id })
  return {
    ...kugouSource,
    id: script.id,
    name: script.name,
    async search(q) {
      return (await kugouSource.search!(q)).map(map)
    },
    async searchPage(q, page) {
      const result = await kugouSource.searchPage!(q, page)
      return { ...result, tracks: result.tracks.map(map) }
    },
    async getArtistSongs(id) {
      return (await kugouSource.getArtistSongs!(id)).map(map)
    },
    async getLyrics(t) {
      return kugouSource.getLyrics!({ ...t, id: t.nativeId, sourceId: 'kugou' })
    },
    async getStream(track, signal) {
      return { url: await runScript(script, track, signal), mimeType: 'audio/mpeg' }
    },
  }
}
