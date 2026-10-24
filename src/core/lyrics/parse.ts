export interface LyricLine {
  time: number
  text: string
}

const TIME_TAG = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

/**
 * 解析 LRC：
 * - 支持一行多个时间标签
 * - 支持 [offset:±ms]
 * - 忽略 [ti:]/[ar:] 等元数据与空行
 */
export function parseLrc(raw: string): LyricLine[] {
  const offsetMatch = raw.match(/\[offset:\s*([+-]?\d+)\s*\]/i)
  const offset = offsetMatch ? Number(offsetMatch[1]) / 1000 : 0
  const lines: LyricLine[] = []

  for (const rawLine of raw.split(/\r?\n/)) {
    TIME_TAG.lastIndex = 0
    const times: number[] = []
    let match: RegExpExecArray | null

    while ((match = TIME_TAG.exec(rawLine)) !== null) {
      const minutes = Number(match[1])
      const seconds = Number(match[2])
      const fraction = match[3] ? Number(`0.${match[3]}`) : 0
      times.push(minutes * 60 + seconds + fraction)
    }

    if (times.length === 0) continue

    const text = rawLine.replace(TIME_TAG, '').trim()
    if (!text) continue

    for (const time of times) {
      lines.push({ time: Math.max(0, time - offset), text })
    }
  }

  return lines.sort((a, b) => a.time - b.time)
}

/**
 * 当前播放时间对应的歌词行下标；没有则返回 -1。
 * 允许 150ms 提前量，避免人耳感觉"慢半拍"。
 */
export function findActiveLine(lines: LyricLine[], time: number): number {
  let active = -1
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (!line) continue
    if (line.time <= time + 0.15) active = i
    else break
  }
  return active
}
