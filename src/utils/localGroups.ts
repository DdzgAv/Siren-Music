import type { Track } from '@/core/source/types'

export type GroupBy = 'folder' | 'album' | 'artist'

export interface LocalGroup {
  key: string
  name: string
  tracks: Track[]
  children: Map<string, LocalGroup>
}

export function localGroups(tracks: Track[], by: GroupBy, roots: Map<string, string>) {
  const groups = new Map<string, LocalGroup>()
  const top = new Map<string, LocalGroup>()
  const counts = new Map<string, number>()
  const labels = new Map<string, string>()
  for (const [id, name] of roots) {
    const n = (counts.get(name) ?? 0) + 1
    counts.set(name, n)
    labels.set(id, n === 1 ? name : name + ' (' + n + ')')
  }

  for (const track of tracks) {
    let level = top
    function append(key: string, name: string) {
      let group = groups.get(key)
      if (!group) {
        group = { key, name, tracks: [], children: new Map() }
        groups.set(key, group)
        level.set(key, group)
      }
      group.tracks.push(track)
      level = group.children
    }

    if (by !== 'folder') {
      const name = track[by] || (by === 'album' ? '未知专辑' : '未知艺术家')
      append(by + ':' + name, name)
      continue
    }
    // 同名目录的相对路径可能完全相同。只用来源前缀做索引，不把内部 ID 当作路径展示。
    const prefix = track.id.match(/^local:(\/[^/]+\/)/)?.[1]
    const root = prefix && labels.get(prefix)
    const dirs = track.nativeId.split('/').slice(0, -1)
    let key = root && prefix ? prefix : dirs.length ? 'legacy/' : 'files/'
    append(key, root || (dirs.length ? '旧曲库' : '单独导入'))
    for (const dir of dirs) {
      key += dir + '/'
      append(key, dir)
    }
  }
  return { top, groups }
}

export function visibleGroups(top: Map<string, LocalGroup>, toggled: Set<string>) {
  const rows: { group: LocalGroup; depth: number; open: boolean }[] = []
  function visit(level: Map<string, LocalGroup>, depth: number) {
    const sorted = [...level.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'zh-CN', { numeric: true }),
    )
    for (const group of sorted) {
      const open = depth === 0 ? !toggled.has(group.key) : toggled.has(group.key)
      rows.push({ group, depth, open })
      if (open && group.children.size) visit(group.children, depth + 1)
    }
  }
  visit(top, 0)
  return rows
}
