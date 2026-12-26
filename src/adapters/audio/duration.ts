// 只读媒体头，避免在模型分离前把整首歌解码进内存。
export async function readAudioDuration(file: Blob, signal: AbortSignal): Promise<number> {
  signal.throwIfAborted()
  const audio = new Audio()
  const url = URL.createObjectURL(file)
  try {
    return await new Promise<number>((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer)
        signal.removeEventListener('abort', finish)
        if (signal.aborted) reject(signal.reason)
        else if (!audio.error && Number.isFinite(audio.duration) && audio.duration > 0)
          resolve(audio.duration)
        else reject(new Error('无法读取音频时长，请选择 WAV、MP3 或 FLAC'))
      }
      const timer = setTimeout(finish, 10000)
      signal.addEventListener('abort', finish, { once: true })
      audio.onloadedmetadata = audio.onerror = finish
      audio.preload = 'metadata'
      audio.src = url
    })
  } finally {
    audio.onloadedmetadata = audio.onerror = null
    audio.removeAttribute('src')
    audio.load()
    URL.revokeObjectURL(url)
  }
}
