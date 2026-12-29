import { afterEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import TrackList from '@/components/library/TrackList.vue'

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

const tracks = Array.from({ length: 1000 }, (_, i) => ({
  id: 'local:' + i,
  nativeId: i + '.wav',
  sourceId: 'local',
  title: '歌曲' + i,
  artist: '测试',
  album: '专辑',
  duration: 30,
  format: 'wav',
}))

async function render(scrollPage = false) {
  const detail = document.createElement('div')
  detail.className = 'detail'
  detail.style.overflowY = scrollPage ? 'visible' : 'auto'
  document.body.append(detail)
  Object.defineProperty(detail, 'clientHeight', { value: 560 })
  const wrapper = mount(TrackList, {
    attachTo: detail,
    props: { tracks, local: true, swipeDelete: true },
  })
  await nextTick()
  const list = wrapper.get<HTMLElement>('.rows').element
  async function scroll(row: number) {
    vi.spyOn(list, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -row * 56, 800, 56000))
    const container = scrollPage ? window : detail
    container.dispatchEvent(new Event('scroll'))
    await nextTick()
  }
  return { wrapper, list, scroll }
}

it.each([true, false])(
  '仅挂载可见区和缓冲行，滚动后使用真实序号和播放下标，整页滚动 %s',
  async (page) => {
    const { wrapper, list, scroll } = await render(page)
    expect(list.dataset.total).toBe('1000')
    expect(list.style.height).toBe('56000px')
    expect(wrapper.findAll('.row').length).toBeLessThan(40)
    await scroll(500)
    expect(wrapper.find('[data-index="0"]').exists()).toBe(false)
    const row = wrapper.get('[data-index="505"]')
    expect(row.get('.idx').text()).toBe('506')
    await row.trigger('click')
    expect(wrapper.emitted('play')).toEqual([[505]])
    await scroll(990)
    expect(wrapper.findAll('.idx').at(-1)?.text()).toBe('1000')
    await wrapper.setProps({ tracks: tracks.slice(0, -1) })
    expect(list.style.height).toBe('55944px')
    expect(wrapper.findAll('.idx').at(-1)?.text()).toBe('999')
    await scroll(0)
    expect(wrapper.get('.idx').text()).toBe('1')
  },
)

it('键盘跨窗口定位、播放并在滚动时保留焦点', async () => {
  const { wrapper, scroll } = await render()
  const first = wrapper.get<HTMLElement>('.row')
  first.element.focus()
  await first.trigger('keydown', { key: 'End' })
  await nextTick()
  const last = wrapper.get('[data-index="999"]')
  expect(document.activeElement).toBe(last.element)
  await scroll(990)
  await last.trigger('keydown', { key: 'Enter' })
  expect(wrapper.emitted('play')).toEqual([[999]])
  await last.trigger('keydown', { key: 'Tab', shiftKey: true })
  await nextTick()
  await scroll(0)
  expect(document.activeElement).toBe(wrapper.get('[data-index="998"]').element)
  await wrapper.get('[data-index="998"]').trigger('keydown', { key: 'Home' })
  await nextTick()
  expect(document.activeElement).toBe(wrapper.get('[data-index="0"]').element)
})

it('左滑跨窗口后仍只删除手势起始歌曲', async () => {
  const { wrapper, scroll } = await render()
  vi.useFakeTimers()
  await scroll(500)
  const row = wrapper.get<HTMLElement>('[data-index="502"]')
  row.element.setPointerCapture = vi.fn()
  Object.defineProperty(row.element, 'clientWidth', { value: 400 })
  row.element.dispatchEvent(
    new PointerEvent('pointerdown', { clientX: 350, clientY: 10, pointerId: 1 }),
  )
  row.element.dispatchEvent(
    new PointerEvent('pointermove', { clientX: 50, clientY: 10, pointerId: 1 }),
  )
  await scroll(900)
  row.element.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }))
  await vi.advanceTimersByTimeAsync(350)
  expect(wrapper.emitted('deleteTrack')).toEqual([['local:502']])
  expect(wrapper.emitted('play')).toBeUndefined()
})

it('小列表和在线列表维持完整渲染', async () => {
  const wrapper = mount(TrackList, { props: { tracks: tracks.slice(0, 100), local: true } })
  expect(wrapper.findAll('.row')).toHaveLength(100)
  await wrapper.setProps({ tracks: tracks.slice(0, 150), local: false })
  expect(wrapper.findAll('.row')).toHaveLength(150)
  expect(wrapper.get('.rows').attributes('style')).toBeUndefined()
})
