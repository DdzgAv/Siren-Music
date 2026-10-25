import type { DirectoryPicker, PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'

function getPicker(): DirectoryPicker | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker
}

export function isDirectoryPickerSupported(): boolean {
  return typeof getPicker() === 'function'
}

/**
 * 弹出系统目录选择器。
 * 不支持时返回 null（由调用方提示用户换 Chrome/Edge）。
 */
export async function pickMusicDirectory(): Promise<PickedDirectoryHandle | null> {
  const picker = getPicker()
  if (!picker) return null
  return picker({ mode: 'read' })
}

/**
 * 选择单个/多个音频文件（所有浏览器可用）。
 * 返回空数组表示用户取消。
 */
type FilePickerWindow = Window & {
  showOpenFilePicker?: (options?: { multiple?: boolean }) => Promise<PickedFileHandle[]>
}

/**
 * Chrome/Edge：返回文件句柄，刷新后可以重新授权。
 * 不支持时返回 null，调用方回退到 <input type=file>。
 */
export async function pickAudioFileHandles(): Promise<PickedFileHandle[] | null> {
  const picker = (window as FilePickerWindow).showOpenFilePicker
  if (!picker) return null

  try {
    return await picker({ multiple: true })
  } catch (error) {
    if ((error as DOMException)?.name === 'AbortError') return []
    throw error
  }
}

export function pickAudioFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = '.wav,.mp3,.flac,audio/*'

    input.style.display = 'none'
    document.body.append(input)

    const cleanup = () => input.remove()

    input.addEventListener('change', () => {
      resolve(Array.from(input.files ?? []))
      cleanup()
    })
    input.addEventListener('cancel', () => {
      resolve([])
      cleanup()
    })

    input.click()
  })
}
