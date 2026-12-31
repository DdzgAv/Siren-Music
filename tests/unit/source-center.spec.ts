import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { effectScope, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { allowedUrl, describeScript, runScript } from '@/adapters/lx'
import { restoreSources, selected, useSources } from '@/composables/useSources'
import { getSource, registerSource, clearSources } from '@/core/source/registry'
import { kugouSource } from '@/sources/http'
import { useOnlineSearch } from '@/composables/useOnlineSearch'
import { accountAction, loggedIn, loginOpen } from '@/composables/useKugouAccount'
import { useNotice } from '@/composables/useNotice'

vi.mock('@/adapters/lx', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/adapters/lx')>()),
  runScript: vi.fn(async () => 'https://music.example/demo.wav'),
}))
const song = {
  id: 'h',
  nativeId: 'h',
  sourceId: 'kugou',
  title: 'Demo',
  album: 'Test',
  artist: 'Singer',
  format: 'wav',
  duration: 1,
}
const file = {
  name: 'demo.js',
  size: 25,
  text: async () => '/** @name Demo\n * @version 1.2 */',
} as File

beforeEach(() => {
  localStorage.clear()
  clearSources()
  selected.value = 'kugou'
  registerSource(kugouSource)
})
afterEach(() => {
  clearSources()
  useNotice().clear()
  localStorage.clear()
  selected.value = 'kugou'
  vi.restoreAllMocks()
  vi.clearAllMocks()
})
it('校验脚本元数据，禁止非 HTTPS、带凭据和站内地址', () => {
  expect(describeScript('demo.js', '/* @name My Music\n * @version 1.2 */')).toEqual({
    name: 'My Music',
    version: '1.2',
  })
  expect(() => describeScript('demo.txt', 'hi')).toThrow()
  expect(() => describeScript('demo.js', 'a'.repeat(524289))).toThrow()
  for (const url of [
    'http://bad.example',
    'javascript:alert(1)',
    'https://user@demo.invalid',
    location.origin,
  ])
    expect(() => allowedUrl(url)).toThrow()
  expect(allowedUrl('https://music.example/song').hostname).toBe('music.example')
})
it('导入后保留默认选择，刷新恢复 LX，歌手和搜索结果携带独立来源，停用删除回退', async () => {
  const state = useSources()
  expect(selected.value).toBe('kugou')
  await state.install(file)
  expect(selected.value).toBe('kugou')
  const id = state.scripts.value[0].id
  state.select(id)
  await state.install(file)
  expect(state.error.value).toContain('同名')
  clearSources()
  selected.value = 'local'
  restoreSources()
  expect(selected.value).toBe(id)
  vi.spyOn(kugouSource, 'searchPage').mockResolvedValue({ tracks: [song], total: 1 })
  vi.spyOn(kugouSource, 'getArtistSongs').mockResolvedValue([song])
  const source = getSource(id)!
  const result = await source.searchPage!('demo')
  const t = result.tracks[0]
  expect(t).toMatchObject({ id: id + ':h', sourceId: id, nativeId: 'h' })
  expect(await source.getArtistSongs!('art')).toEqual([t])
  expect((await source.getStream(t)).url).toBe('https://music.example/demo.wav')
  expect(runScript).toHaveBeenCalledWith(expect.objectContaining({ id }), t, undefined)
  state.update(id)
  expect(getSource(id)).toBeUndefined()
  expect(selected.value).toBe('kugou')
  state.update(id)
  expect(getSource(id)).toBeDefined()
  state.update(id, true)
  expect(state.scripts.value).toHaveLength(0)
})
it('搜索过程中切换本地曲库，迟到的在线结果不会覆盖本地结果', async () => {
  let finish!: () => void
  vi.spyOn(kugouSource, 'searchPage').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ tracks: [song], total: 1 })
      }),
  )
  vi.spyOn(kugouSource, 'searchArtists').mockResolvedValue([])
  const owner = effectScope()
  const search = owner.run(() =>
    useOnlineSearch(ref('singer'), ref([{ ...song, sourceId: 'local' }])),
  )!
  selected.value = 'local'
  finish()
  await flushPromises()
  expect(search.songs.value.map((t) => t.sourceId)).toEqual(['local'])
  owner.stop()
})
it('游客打开扫码入口，确认退出后同步登录状态', async () => {
  loggedIn.value = false
  await accountAction()
  expect(loginOpen.value).toBe(true)
  loginOpen.value = false
  loggedIn.value = true
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ ok: true }))
  await accountAction()
  expect(request).toHaveBeenCalledWith('/api/logout', { method: 'POST' })
  expect(loggedIn.value).toBe(false)
})
