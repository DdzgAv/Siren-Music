/**
 * 秒数格式化为 m:ss 或 h:mm:ss。
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'

  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60

  const ss = String(rest).padStart(2, '0')
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${ss}`
  }
  return `${minutes}:${ss}`
}

/**
 * 文件大小格式化（MB，保留一位小数）。
 */
export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—'
  const mb = bytes / 1024 / 1024
  if (mb < 0.1) return '<0.1 MB'
  return `${mb.toFixed(1)} MB`
}
