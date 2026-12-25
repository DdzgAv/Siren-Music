import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { clearSources, registerSource } from '@/core/source/registry'
import { kugouSource } from '@/sources/http'
import { useOnlineSearch } from '@/composables/useOnlineSearch'
import type { Track } from '@/core/source/types'

const result = (id: string) => ({ tracks: [{ id } as Track], total: 3 })
const scope = () => {
  const owner = effectScope()
  const q = ref('A')
  const search = owner.run(() => useOnlineSearch(q))!
  return { owner, q, search }
}

describe('在线搜索请求隔离', () => {
  afterEach(clearSources)
  it('相同关键词重新搜索时，第一次请求不能覆盖最新结果', async () => {
    let finish!: (data: ReturnType<typeof result>) => void
    const first = new Promise<ReturnType<typeof result>>((resolve) => {
      finish = resolve
    })
    const searchPage = vi.fn(async (q: string) => result(q)).mockReturnValueOnce(first)
    registerSource({ ...kugouSource, searchPage, searchArtists: async () => [] })
    const { owner, q, search } = scope()
    q.value = 'B'
    q.value = 'A'
    await flushPromises()
    finish(result('old'))
    await flushPromises()
    expect(search.songs.value[0].id).toBe('A')
    expect(search.loading.value).toBe(false)
    owner.stop()
  })

  it('翻页期间切换关键词，旧页不拼入新列表，歌手失败保留歌曲', async () => {
    let finish!: (data: ReturnType<typeof result>) => void
    const page = new Promise<ReturnType<typeof result>>((resolve) => {
      finish = resolve
    })
    registerSource({
      ...kugouSource,
      searchPage: async (q, n) => (n === 2 ? page : result(q)),
      searchArtists: async () => {
        throw new Error('offline')
      },
    })
    const { owner, q, search } = scope()
    await flushPromises()
    const old = search.loadMore()
    q.value = 'B'
    await flushPromises()
    finish(result('A-2'))
    await old
    expect(search.songs.value.map((t) => t.id)).toEqual(['B'])
    expect(search.loadingMore.value).toBe(false)
    owner.stop()
  })

  it('歌手切换和取消后不会显示旧结果', async () => {
    let finish!: (data: Track[]) => void
    const oldSongs = new Promise<Track[]>((resolve) => {
      finish = resolve
    })
    registerSource({
      ...kugouSource,
      searchPage: async (q) => result(q),
      searchArtists: async () => [],
      getArtistSongs: async (id) => (id === '1' ? oldSongs : result(id).tracks),
    })
    const { owner, search } = scope()
    const first = search.selectArtist({ id: '1', name: 'one' })
    await search.selectArtist({ id: '2', name: 'two' })
    finish(result('1').tracks)
    await first
    expect(search.visibleTracks.value[0].id).toBe('2')
    search.clearArtist()
    expect(search.visibleTracks.value[0].id).toBe('A')
    owner.stop()
  })
})
