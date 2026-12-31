import { ref } from 'vue'
import { useNotice } from './useNotice'

export const loggedIn = ref(false)
export const onlineReady = ref(false)
export const loginOpen = ref(false)
let generation = 0
export async function checkHealth() {
  const id = ++generation
  try {
    const res = await fetch('/api/health')
    if (!res.ok) throw new Error()
    const data = await res.json()
    if (id !== generation) return
    onlineReady.value = !!data.ok
    loggedIn.value = !!data.loggedIn
  } catch {
    if (id === generation) {
      onlineReady.value = false
      loggedIn.value = false
    }
  }
}
export function loginSuccess() {
  generation++
  loggedIn.value = true
  onlineReady.value = true
}
export async function accountAction() {
  if (!loggedIn.value) {
    loginOpen.value = true
    return
  }
  if (!window.confirm('确认退出酷狗？使用同一网关的其他浏览器也会退出登录。')) return
  try {
    const res = await fetch('/api/logout', { method: 'POST' })
    if (!res.ok || !(await res.json()).ok) throw new Error()
    generation++
    loggedIn.value = false
    useNotice().notify('已退出酷狗')
  } catch {
    useNotice().notify('退出失败，请检查网关')
  }
}
