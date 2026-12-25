export type PlayMode = 'sequential' | 'repeat-all' | 'repeat-one' | 'shuffle'

export const PLAY_MODES: PlayMode[] = ['sequential', 'repeat-all', 'repeat-one', 'shuffle']

export const MODE_LABELS: Record<PlayMode, string> = {
  sequential: '顺序播放',
  'repeat-all': '列表循环',
  'repeat-one': '单曲循环',
  shuffle: '随机播放',
}

/**
 * 生成播放顺序（队列下标数组）。
 * 随机模式下当前曲目排在最前，避免切到随机模式时立刻跳歌。
 */
export function buildOrder(
  length: number,
  mode: PlayMode,
  currentIndex: number,
  rng: () => number = Math.random,
): number[] {
  const indices = Array.from({ length }, (_, index) => index)
  if (mode !== 'shuffle') return indices

  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const a = indices[i]
    const b = indices[j]
    if (a === undefined || b === undefined) continue
    indices[i] = b
    indices[j] = a
  }

  const position = indices.indexOf(currentIndex)
  if (position > 0) {
    indices.splice(position, 1)
    indices.unshift(currentIndex)
  }
  return indices
}

/**
 * 下一首在 order 中的位置；返回 -1 表示顺序播完。
 */
export function nextCursor(cursor: number, length: number, mode: PlayMode): number {
  if (length === 0) return -1
  if (mode === 'repeat-one') return cursor
  const next = cursor + 1
  if (next < length) return next
  return mode === 'sequential' ? -1 : 0
}

/**
 * 上一首在 order 中的位置；顺序模式到头停住，其余模式循环。
 */
export function prevCursor(cursor: number, length: number, mode: PlayMode): number {
  if (length === 0) return -1
  if (mode === 'repeat-one') return cursor
  const prev = cursor - 1
  if (prev >= 0) return prev
  return mode === 'sequential' ? 0 : length - 1
}

export function cycleMode(mode: PlayMode): PlayMode {
  const index = PLAY_MODES.indexOf(mode)
  return PLAY_MODES[(index + 1) % PLAY_MODES.length] ?? 'sequential'
}

/** 某个音源需要重新登录时，跳过它的剩余条目，最多检查一圈。 */
export function nextSourceIndex(
  order: number[],
  cursor: number,
  mode: PlayMode,
  sourceAt: (i: number) => string,
) {
  const current = sourceAt(order[cursor])
  for (let i = 1; i < order.length; i++) {
    cursor = nextCursor(cursor, order.length, mode === 'repeat-one' ? 'repeat-all' : mode)
    if (cursor === -1) break
    if (sourceAt(order[cursor]) !== current) return order[cursor]
  }
  return -1
}
