import { setGain } from './gain'

type HandleTrack = MediaStreamTrack & {
  getCaptureHandle?: () => { origin?: string; handle?: string } | null
}

export function publishAudioTab(id: string) {
  const devices = navigator.mediaDevices as MediaDevices & {
    setCaptureHandleConfig?: (config: {
      exposeOrigin: boolean
      handle: string
      permittedOrigins: string[]
    }) => void
  }
  if (!devices?.setCaptureHandleConfig) throw new Error('请使用桌面版 Chrome 或 Edge')
  devices.setCaptureHandleConfig({
    exposeOrigin: true,
    handle: id,
    permittedOrigins: [location.origin],
  })
}

function matches(video: HandleTrack, id: string) {
  const info = video.getCaptureHandle?.()
  return (
    video.readyState === 'live' &&
    video.getSettings().displaySurface === 'browser' &&
    info?.origin === location.origin &&
    info.handle === id
  )
}

// 画面轨只用于核对本次音源页身份，绝不接入预览、网络或录音器。
export async function shareAudioTab(id: string, signal: AbortSignal, onEnd: () => void) {
  const devices = navigator.mediaDevices
  if (!devices?.getDisplayMedia)
    throw new Error('请通过 HTTPS 或 localhost 使用桌面版 Chrome 或 Edge')
  const options = {
    video: { displaySurface: 'browser', frameRate: { ideal: 10 }, width: { ideal: 320 } },
    audio: {
      suppressLocalAudioPlayback: true,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    selfBrowserSurface: 'exclude',
    surfaceSwitching: 'exclude',
    systemAudio: 'exclude',
  }
  const stream = await devices.getDisplayMedia(options)
  const [video] = stream.getVideoTracks()
  const [audio] = stream.getAudioTracks()
  const events = new AbortController()
  const stop = () => {
    events.abort()
    signal.removeEventListener('abort', stop)
    stream.getTracks().forEach((t) => t.stop())
  }
  function finish() {
    stop()
    onEnd()
  }
  try {
    signal.throwIfAborted()
    if (!video || !matches(video, id))
      throw new Error('请只选择本次打开的「Siren Music 授权音源」标签页')
    if (!audio || audio.readyState !== 'live')
      throw new Error('没有收到音频，请勾选「同时分享标签页音频」后重试')
    const opts = { signal: events.signal }
    video.addEventListener(
      'capturehandlechange',
      () => {
        if (!matches(video, id)) finish()
      },
      opts,
    )
    video.addEventListener('ended', finish, opts)
    audio.addEventListener('ended', finish, opts)
    signal.addEventListener('abort', stop, { once: true })
    return new MediaStream([audio])
  } catch (error) {
    stop()
    throw error
  }
}

// 保留立体声两侧信号，衰减中央声道的主唱频段，低频和高频单独回填。
export function connectLiveBacking(ctx: AudioContext, stream: MediaStream, output: GainNode) {
  const source = ctx.createMediaStreamSource(stream)
  const stereo = ctx.createGain()
  stereo.channelCount = 2
  stereo.channelCountMode = 'explicit'
  source.connect(stereo)
  const mid = ctx.createGain()
  mid.channelCount = 1
  mid.channelCountMode = 'explicit'
  stereo.connect(mid)
  const subtract = ctx.createGain()
  subtract.gain.value = -1
  mid.connect(subtract)
  const correction = ctx.createGain()
  subtract.connect(correction)
  const filters = (['lowpass', 'highpass'] as const).map((type) => {
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = type === 'lowpass' ? 125 : 8500
    filter.Q.value = -3
    mid.connect(filter)
    filter.connect(correction)
    return filter
  })
  const mix = ctx.createGain()
  stereo.connect(mix)
  correction.connect(mix)
  mix.connect(output)
  return {
    reference: stereo,
    monitor(enabled: boolean) {
      setGain(mix.gain, enabled ? 1 : 0, ctx.currentTime)
    },
    strength(value: number) {
      setGain(correction.gain, Math.min(1, Math.max(0, value)), ctx.currentTime)
    },
    close() {
      for (const node of [source, stereo, mid, subtract, correction, ...filters, mix])
        node.disconnect()
    },
  }
}
