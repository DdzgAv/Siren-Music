import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { getSource } from '@/core/source/registry'
import type { Artist, Track } from '@/core/source/types'
import { selected } from './useSources'
import { useNotice } from './useNotice'

export function useOnlineSearch(keyword: Ref<string>, local?: Ref<Track[]>) {
  const { notify } = useNotice()
  const songs = ref<Track[]>([])
  const total = ref(0)
  const page = ref(1)
  const artists = ref<Artist[]>([])
  const selectedArtist = ref<Artist | null>(null)
  const artistSongs = ref<Track[]>([])
  const loading = ref(false)
  const loadingMore = ref(false)
  const artistLoading = ref(false)
  const error = ref('')
  const visibleTracks = computed(() => (selectedArtist.value ? artistSongs.value : songs.value))
  const remaining = computed(() => Math.max(total.value - songs.value.length, 0))

  // 分页属于一次关键词查询。歌手切换单独计数，避免取消后再次选中同一歌手时写入旧结果。
  let queryId = 0
  let artistId = 0
  function clearArtist() {
    artistId++
    selectedArtist.value = null
    artistSongs.value = []
    artistLoading.value = false
  }

  async function runSearch(query: string) {
    const id = ++queryId
    clearArtist()
    songs.value = []
    artists.value = []
    total.value = 0
    page.value = 1
    loadingMore.value = false
    loading.value = !!query
    error.value = ''
    if (!query) return

    if (selected.value === 'local') {
      const term = query.toLowerCase()
      songs.value = (local?.value ?? []).filter((t) =>
        [t.title, t.artist, t.album].some((v) => v?.toLowerCase().includes(term)),
      )
      total.value = songs.value.length
      loading.value = false
      return
    }
    try {
      const source = getSource(selected.value)
      if (!source?.searchPage) throw new Error('在线音源未注册')
      const [result, artistList] = await Promise.all([
        source.searchPage(query, 1),
        source.searchArtists?.(query).catch(() => null) ?? [],
      ])
      if (id !== queryId) return
      songs.value = result.tracks
      total.value = result.tracks.length ? result.total : 0
      artists.value = artistList ?? []
      if (!artistList) notify('歌手列表暂不可用')
      if (!result.tracks.length && !artists.value.length) error.value = '没有找到结果'
    } catch (cause) {
      if (id === queryId) error.value = cause instanceof Error ? cause.message : '搜索失败'
    } finally {
      if (id === queryId) loading.value = false
    }
  }

  async function loadMore() {
    if (loadingMore.value || remaining.value === 0) return
    const id = queryId
    loadingMore.value = true
    try {
      const source = getSource(selected.value)
      if (!source?.searchPage) return
      const next = page.value + 1
      const result = await source.searchPage(keyword.value, next)
      if (id !== queryId) return
      songs.value = [...songs.value, ...result.tracks]
      total.value = result.tracks.length ? result.total : songs.value.length
      page.value = next
    } catch (cause) {
      if (id === queryId) notify(cause instanceof Error ? cause.message : '加载失败')
    } finally {
      if (id === queryId) loadingMore.value = false
    }
  }

  async function selectArtist(artist: Artist) {
    if (selectedArtist.value?.id === artist.id) return clearArtist()
    const id = ++artistId
    selectedArtist.value = artist
    artistLoading.value = true
    artistSongs.value = []
    try {
      const source = getSource(selected.value)
      if (!source?.getArtistSongs) throw new Error('音源不支持歌手歌曲')
      const result = await source.getArtistSongs(artist.id)
      if (id === artistId) artistSongs.value = result
    } catch (cause) {
      if (id === artistId) notify(cause instanceof Error ? cause.message : '歌手歌曲加载失败')
    } finally {
      if (id === artistId) artistLoading.value = false
    }
  }

  watch(
    [keyword, selected, () => (selected.value === 'local' ? local?.value : undefined)],
    ([q]) => runSearch(q),
    { immediate: true, flush: 'sync' },
  )
  onScopeDispose(() => {
    queryId++
    artistId++
  })
  return {
    songs,
    total,
    artists,
    selectedArtist,
    artistSongs,
    loading,
    loadingMore,
    artistLoading,
    error,
    visibleTracks,
    remaining,
    loadMore,
    selectArtist,
    clearArtist,
  }
}
