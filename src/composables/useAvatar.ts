import { ref } from 'vue'
import { makeCoverDataUrl } from '@/services/cover-cache'

const KEY = 'siren:avatar:v1'
function readAvatar() {
  try {
    const data = localStorage.getItem(KEY)
    return data?.startsWith('data:image/jpeg;base64,') ? data : ''
  } catch {
    return ''
  }
}
export const avatar = ref(readAvatar())

export async function saveAvatar(file?: File) {
  let value = ''
  if (file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw Error('请选择 JPG、PNG 或 WebP 图片')
    }
    const url = URL.createObjectURL(file)
    try {
      value = (await makeCoverDataUrl(url)) ?? ''
      if (!value) throw Error('无法读取头像，请更换图片')
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  persistAvatar(value)
}

export function persistAvatar(value: string) {
  if (value && !value.startsWith('data:image/jpeg;base64,')) throw Error('头像生成失败')
  try {
    if (value) localStorage.setItem(KEY, value)
    else localStorage.removeItem(KEY)
    avatar.value = value
  } catch {
    throw Error('头像保存失败，请检查浏览器存储空间和权限')
  }
}
