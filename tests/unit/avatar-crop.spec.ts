import { afterEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import AvatarCropDialog from '@/components/settings/AvatarCropDialog.vue'
import { avatar } from '@/composables/useAvatar'
import { cropBounds } from '@/utils/avatarCrop'

const dialogMethods = ['showModal', 'close'] as const
const original = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype)
afterEach(() => {
  for (const key of dialogMethods) {
    if (original[key]) Object.defineProperty(HTMLDialogElement.prototype, key, original[key])
    else Reflect.deleteProperty(HTMLDialogElement.prototype, key)
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  avatar.value = ''
  localStorage.clear()
})

it('按短边取正方形，缩放与拖动始终限制在原图范围内', () => {
  expect(cropBounds(800, 400, { x: 400, y: 200, zoom: 0.2 })).toEqual({
    x: 400,
    y: 200,
    size: 400,
    zoom: 1,
  })
  expect(cropBounds(400, 800, { x: -100, y: 1000, zoom: 2 })).toEqual({
    x: 100,
    y: 700,
    size: 200,
    zoom: 2,
  })
  expect(cropBounds(500, 500, { x: 800, y: 0, zoom: 10 })).toEqual({
    x: 450,
    y: 50,
    size: 100,
    zoom: 5,
  })
})

enableAutoUnmount(afterEach)

async function openCrop() {
  // jsdom 不提供原生模态框方法，实际焦点与关闭行为由浏览器验证。
  for (const key of dialogMethods) {
    Object.defineProperty(HTMLDialogElement.prototype, key, { configurable: true, value: vi.fn() })
  }
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 800
      naturalHeight = 600
      decode() {
        return Promise.resolve()
      }
      removeAttribute() {}
    },
  )
  const revoke = vi.fn()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:test'
      static revokeObjectURL = revoke
    },
  )
  const drawImage = vi.fn()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return { canvas: this, drawImage, fillRect: vi.fn() } as unknown as CanvasRenderingContext2D
  })
  const encode = vi
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockReturnValue('data:image/jpeg;base64,AA==')
  const panel = mount(AvatarCropDialog, {
    props: { file: new File(['data'], 'pic.png', { type: 'image/png' }) },
    global: { stubs: { teleport: true } },
  })
  await flushPromises()
  return { panel, drawImage, encode, revoke }
}

it('调整时同步重绘裁剪区和预览，取消不编码也不写入', async () => {
  const { panel, drawImage, encode, revoke } = await openCrop()
  avatar.value = 'previous'
  await panel.get('input').setValue('2')
  expect(drawImage).toHaveBeenCalledTimes(4)
  expect(drawImage.mock.calls[2].slice(1, 5)).toEqual([250, 150, 300, 300])
  await panel.get('dialog').trigger('cancel')
  expect(panel.emitted('close')).toHaveLength(1)
  expect(encode).not.toHaveBeenCalled()
  expect(avatar.value).toBe('previous')
  expect(localStorage.length).toBe(0)
  panel.unmount()
  expect(revoke).toHaveBeenCalledWith('blob:test')
})

it('确认时写入，存储失败保留旧头像和裁剪窗口，可重试', async () => {
  const { panel } = await openCrop()
  avatar.value = 'previous'
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw Error('quota')
  })
  await panel.get('footer button:last-child').trigger('click')
  expect(panel.get('[role=alert]').text()).toContain('头像保存失败')
  expect(panel.emitted('close')).toBeUndefined()
  expect(avatar.value).toBe('previous')
  await panel.get('footer button:last-child').trigger('click')
  expect(panel.emitted('close')).toHaveLength(1)
  expect(avatar.value).toBe('data:image/jpeg;base64,AA==')
  expect(localStorage.getItem('siren:avatar:v1')).toBe(avatar.value)
})
