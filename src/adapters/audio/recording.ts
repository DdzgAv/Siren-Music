const FORMATS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

export function recordingFileName(title: string, mimeType: string): string {
  const name = title.replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').trim() || '未命名'
  const format = mimeType.split(';')[0]?.toLowerCase()
  const extension =
    format === 'audio/wav'
      ? 'wav'
      : format === 'audio/mp4'
        ? 'm4a'
        : format === 'audio/ogg'
          ? 'ogg'
          : 'webm'
  return `K歌-${name}.${extension}`
}

export function startAudioRecording(stream: MediaStream) {
  const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format))
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
  const chunks: Blob[] = []
  const result = new Promise<Blob>((resolve, reject) => {
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    })
    recorder.addEventListener(
      'stop',
      () => {
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type })
        if (blob.size > 0) resolve(blob)
        else reject(new Error('没有录到有效音频，请重试'))
      },
      { once: true },
    )
    recorder.addEventListener('error', () => reject(new Error('录音发生错误，请重试')), {
      once: true,
    })
  })
  recorder.start(1000)
  return {
    result,
    stop() {
      if (recorder.state !== 'inactive') recorder.stop()
    },
  }
}
