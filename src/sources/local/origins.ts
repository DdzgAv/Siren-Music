import type { PickedEntry } from '@/types/fs'

// 索引使用以 / 开头的内部路径，不会与旧版相对路径重名。
export function createOrigins<T extends PickedEntry>() {
  const entries = new Map<T, string>()

  async function remember(handle: T): Promise<string> {
    for (const [previous, key] of entries) {
      if (previous === handle) return key
      if (previous.name !== handle.name) continue
      try {
        if (await previous.isSameEntry?.(handle)) {
          entries.delete(previous)
          entries.set(handle, key)
          return key
        }
      } catch {
        // 旧句柄失效时无法确认文件身份，保留两条记录。
      }
    }
    const key = '/' + crypto.randomUUID() + '/'
    entries.set(handle, key)
    return key
  }

  function restore(handles: T[], keys: string[] = []) {
    entries.clear()
    handles.forEach((handle, i) =>
      entries.set(handle, keys[i] || '/legacy-' + crypto.randomUUID() + '/'),
    )
  }

  return {
    remember,
    restore,
    handles: () => [...entries.keys()],
    keys: () => [...entries.values()],
    prefix: (handle: T) => entries.get(handle) ?? '',
  }
}

export function fileKey(track: { id: string; nativeId: string }): string {
  return track.id.startsWith('local:/') ? track.id.slice('local:'.length) : track.nativeId
}
