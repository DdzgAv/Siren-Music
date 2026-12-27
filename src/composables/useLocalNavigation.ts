import { computed, ref, watch } from 'vue'
import type { GroupBy, LocalGroup } from '@/utils/localGroups'
import { localGroups, visibleGroups } from '@/utils/localGroups'
import { getRoots, rootPrefix } from '@/sources/local/roots'
import { useLibraryStore } from '@/stores/library'

interface Location {
  mode: GroupBy
  key: string
}

export function useLocalNavigation() {
  const library = useLibraryStore()
  const history = ref<Location[]>([{ mode: 'folder', key: '' }])
  const cursor = ref(0)
  const page = computed(() => history.value[cursor.value])
  const mode = computed(() => page.value.mode)
  const toggled = ref(new Set<string>())
  const roots = computed(() => {
    // 目录句柄在曲库更新前登记，随每批曲目重新读取。
    if (!library.tracks.length) return new Map<string, string>()
    return new Map(getRoots().map((root) => [rootPrefix(root), root.name]))
  })
  const tree = computed(() => localGroups(library.tracks, mode.value, roots.value))
  const rows = computed(() => visibleGroups(tree.value.top, toggled.value))
  const active = computed(() => tree.value.groups.get(page.value.key))

  // 删除最后一首、或历史记录指向已移除的分组时，退回当前分类的全部歌曲。
  watch([page, tree], () => {
    if (page.value.key && !active.value) page.value.key = ''
  })

  function visit(group: GroupBy, key = '') {
    if (mode.value === group && page.value.key === key) return
    history.value.splice(cursor.value + 1, Infinity, { mode: group, key })
    cursor.value++
  }

  function move(offset: -1 | 1) {
    if (!history.value[cursor.value + offset]) return
    cursor.value += offset
    if (mode.value !== 'folder' || !active.value) return
    // 回到深层目录时展开祖先，保证选中项在目录树里可见。
    for (const root of tree.value.top.values()) reveal(root, 0, active.value.key)
  }

  function reveal(group: LocalGroup, depth: number, key: string) {
    if (group.key === key || !key.startsWith(group.key)) return
    if (depth === 0) toggled.value.delete(group.key)
    else toggled.value.add(group.key)
    for (const child of group.children.values()) reveal(child, depth + 1, key)
  }

  function toggle(key: string) {
    if (!toggled.value.delete(key)) toggled.value.add(key)
  }

  return {
    mode,
    rows,
    active,
    roots,
    visit,
    toggle,
    move,
    canBack: computed(() => cursor.value > 0),
    canForward: computed(() => cursor.value + 1 < history.value.length),
  }
}
