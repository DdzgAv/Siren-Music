import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import BilibiliLogin from '@/components/player/BilibiliLogin.vue'

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function mockAccount(...steps: string[]) {
  const fetch = vi.fn(async (url: string) => {
    const method = url.split('/').pop()?.split('?')[0]
    if (method === 'qr') return Response.json({ image: 'data:image/svg+xml;base64,AAAA' })
    if (method === 'poll') return Response.json({ status: steps.shift() })
    return Response.json({ loggedIn: false })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

it('notifies the dialog only after confirmation and after logout', async () => {
  const fetch = mockAccount('scanned', 'confirmed')
  const view = mount(BilibiliLogin)
  Object.assign(view.get('dialog').element, { showModal: vi.fn(), close: vi.fn() })
  await flushPromises()
  await view.get('.login').trigger('click')
  await flushPromises()
  expect(view.find('img').exists()).toBe(true)
  const checkbox = view.get<HTMLInputElement>('input[type=checkbox]')
  expect(checkbox.element.checked).toBe(true)
  expect(view.get('.remember').text()).toBe('保持登录')
  await vi.advanceTimersByTimeAsync(2000)
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/poll\?remember=true$/)
  expect(view.text()).toContain('已扫码')
  expect(view.emitted('change')).toBeUndefined()
  await vi.advanceTimersByTimeAsync(2000)
  expect(view.text()).toContain('已登录')
  expect(view.find('img').exists()).toBe(false)
  expect(view.emitted('change')).toHaveLength(1)
  await view.get('.login').trigger('click')
  await flushPromises()
  expect(view.emitted('change')).toHaveLength(2)
  expect(view.text()).toContain('未登录')
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/logout$/)
})

it('stops polling on expiry and cancellation', async () => {
  const fetch = mockAccount('expired')
  const view = mount(BilibiliLogin)
  Object.assign(view.get('dialog').element, { showModal: vi.fn(), close: vi.fn() })
  await view.get('.login').trigger('click')
  await flushPromises()
  await view.get('input[type=checkbox]').setValue(false)
  await vi.advanceTimersByTimeAsync(8000)
  expect(fetch.mock.calls.at(-1)?.[0]).toMatch(/poll$/)
  expect(view.text()).toContain('二维码已过期')
  await view.get('dialog button').trigger('click')
  await flushPromises()
  expect(view.get<HTMLInputElement>('input[type=checkbox]').element.checked).toBe(false)
  await view.get('dialog').trigger('cancel')
  await vi.advanceTimersByTimeAsync(8000)
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/poll'))).toHaveLength(1)
  expect(view.emitted('change')).toBeUndefined()
})

it('retrieves the saved login on retry after a gateway outage without requesting a new QR', async () => {
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new TypeError())
    .mockResolvedValueOnce(Response.json({ loggedIn: true }))
  vi.stubGlobal('fetch', fetch)
  const view = mount(BilibiliLogin)
  Object.assign(view.get('dialog').element, { showModal: vi.fn(), close: vi.fn() })
  await flushPromises()
  expect(view.text()).toContain('连接失败')
  await view.get('.login').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('已登录')
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/video/bilibili/session',
    '/api/video/bilibili/session',
  ])
})

it('recognizes login from another tab without replacing it with a QR code', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ loggedIn: false }))
    .mockResolvedValueOnce(Response.json({ loggedIn: true }))
  vi.stubGlobal('fetch', fetch)
  const view = mount(BilibiliLogin)
  Object.assign(view.get('dialog').element, { showModal: vi.fn(), close: vi.fn() })
  await flushPromises()
  await view.get('.login').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('已登录')
  expect(view.find('img').exists()).toBe(false)
  expect(view.emitted('change')).toHaveLength(1)
})
