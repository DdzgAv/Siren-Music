import { reactive, watch } from 'vue'
import { useNotice } from './useNotice'
const key = 'siren:mix:v1'
const initial = { voice: 0.85, reverb: 0.2, delay: 0.12 }
export const mixDefaults = reactive({ ...initial })
try {
  const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
  for (const k of Object.keys(initial) as (keyof typeof initial)[]) {
    const v = saved?.[k]
    if (Number.isFinite(v) && v >= 0 && v <= 1) mixDefaults[k] = v
  }
} catch {
  /* 使用默认音效 */
}
watch(mixDefaults, () => {
  try {
    localStorage.setItem(key, JSON.stringify(mixDefaults))
  } catch {
    useNotice().notify('无法保存音效，当前页面仍可使用')
  }
})
export function resetDefaults() {
  Object.assign(mixDefaults, initial)
}
