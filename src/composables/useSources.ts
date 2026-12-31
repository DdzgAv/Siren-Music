import { computed, ref, shallowRef } from 'vue'
import { registerSource, unregisterSource } from '@/core/source/registry'
import { lxSource } from '@/sources/lx'
import { describeScript, runScript, revokeAccess, type ScriptSource } from '@/adapters/lx'

export const online = import.meta.env.VITE_ENABLE_ONLINE !== 'false'
const key = 'siren:sources:v1'
const builtin = online ? 'kugou' : 'local'
const scripts = shallowRef<ScriptSource[]>([])
export const selected = ref(builtin)
export const sources = computed(() => [
  ...(online ? [{ id: 'kugou', name: '酷狗音乐' }] : []),
  { id: 'local', name: '本地曲库' },
  ...scripts.value.filter((s) => s.enabled).map(({ id, name }) => ({ id, name })),
])
export const currentName = computed(() => sources.value.find((s) => s.id === selected.value)?.name)
export function restoreSources() {
  if (!online) return
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!Array.isArray(saved?.scripts)) return
    const ids = new Set()
    const valid: ScriptSource[] = []
    for (const s of saved.scripts) {
      if (
        !/^lx-[a-f0-9-]{36}$/.test(s?.id) ||
        ids.has(s.id) ||
        typeof s.code !== 'string' ||
        typeof s.name !== 'string' ||
        typeof s.version !== 'string' ||
        typeof s.enabled !== 'boolean'
      )
        continue
      ids.add(s.id)
      valid.push(s)
      if (s.enabled) registerSource(lxSource(s))
    }
    scripts.value = valid
    selected.value =
      saved.selected !== 'local' && sources.value.some((s) => s.id === saved.selected)
        ? saved.selected
        : builtin
  } catch {
    /* 存储不可用时保留内置音源 */
  }
}

export function useSources() {
  const error = ref('')
  function save(list: ScriptSource[], id: string) {
    error.value = ''
    try {
      localStorage.setItem(key, JSON.stringify({ selected: id, scripts: list }))
    } catch {
      error.value = '浏览器空间不足或禁止保存设置'
      return false
    }
    scripts.value = list
    selected.value = id
    return true
  }
  function select(id: string) {
    if (sources.value.some((s) => s.id === id)) save(scripts.value, id)
  }
  async function install(file: File) {
    error.value = ''
    try {
      if (!online || file.size > 524288) throw new Error('请启用在线模式并选择 512 KB 内的 JS 文件')
      const code = await file.text()
      const script = {
        ...describeScript(file.name, code),
        id: 'lx-' + crypto.randomUUID(),
        code,
        enabled: true,
      }
      if (
        sources.value.some((s) => s.name === script.name) ||
        scripts.value.some((s) => s.name === script.name)
      )
        throw new Error('已有同名音源，请先移除旧版')
      await runScript(script)
      if (save([...scripts.value, script], selected.value)) registerSource(lxSource(script))
    } catch (e) {
      error.value = e instanceof Error ? e.message : '导入失败'
    }
  }
  function update(id: string, remove = false) {
    const item = scripts.value.find((s) => s.id === id)
    if (!item) return
    const next = { ...item, enabled: !item.enabled }
    const list = remove
      ? scripts.value.filter((s) => s !== item)
      : scripts.value.map((s) => (s === item ? next : s))
    if (!save(list, selected.value === id ? builtin : selected.value)) return
    revokeAccess(id)
    unregisterSource(id)
    if (!remove && next.enabled) registerSource(lxSource(next))
  }
  return { scripts, error, select, install, update }
}
