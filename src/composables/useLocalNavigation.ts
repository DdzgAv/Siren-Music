import { computed, ref, watch } from 'vue'
import { localGroups, visibleGroups } from '@/utils/localGroups'
import { getRoots, rootPrefix } from '@/sources/local/roots'
import { useLibraryStore } from '@/stores/library'

export function useLocalNavigation() {
  const library = useLibraryStore()
  const history = ref([''])
  const cursor = ref(0)
  const expanded = ref(new Set<string>())
  const roots = computed(() => {
    if (!library.tracks.length) return new Map<string, string>()
    return new Map(getRoots().map((root) => [rootPrefix(root), root.name]))
  })
  const tree = computed(() => localGroups(library.tracks, 'folder', roots.value))
  const rows = computed(() => visibleGroups(tree.value.top, expanded.value))
  const active = computed(() => tree.value.groups.get(history.value[cursor.value]))

  watch(tree, ({ groups }) => {
    // 删除最后一首后，历史中的失效路径也要回到空态。
    history.value = history.value.map((key) => (groups.has(key) ? key : ''))
  })

  function visit(key: string) {
    if (history.value[cursor.value] === key) return
    history.value.splice(cursor.value + 1, Infinity, key)
    cursor.value++
  }

  function move(offset: -1 | 1) {
    const key = history.value[cursor.value + offset]
    if (key === undefined) return
    cursor.value += offset
    for (const parent of tree.value.groups.keys()) {
      if (key !== parent && key.startsWith(parent)) expanded.value.add(parent)
    }
  }

  function toggle(key: string) {
    if (!expanded.value.delete(key)) expanded.value.add(key)
  }

  return {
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
