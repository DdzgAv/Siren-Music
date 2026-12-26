// 播放器的媒体元素始终负责时间轴。暂停、缓冲或跳转时不让分离伴奏继续走时。
export class StemPlayer {
  private buffer?: AudioBuffer
  private source?: AudioBufferSourceNode
  private anchor = 0
  private listeners = new AbortController()

  constructor(
    private audio: HTMLAudioElement,
    private output: GainNode,
  ) {
    const options = { signal: this.listeners.signal }
    for (const event of ['seeking', 'pause', 'waiting', 'ended', 'emptied']) {
      audio.addEventListener(event, this.stop, options)
    }
    for (const event of ['playing', 'seeked']) {
      audio.addEventListener(event, this.restart, options)
    }
    audio.addEventListener(
      'timeupdate',
      () => {
        if (!this.source) return
        const expected = this.output.context.currentTime - this.anchor
        if (Math.abs(expected - audio.currentTime) > 0.08) this.restart()
      },
      options,
    )
  }

  set(buffer?: AudioBuffer) {
    this.buffer = buffer
    this.restart()
  }

  private stop = () => {
    this.source?.stop()
    this.source?.disconnect()
    this.source = undefined
  }

  private restart = () => {
    this.stop()
    const { audio, buffer } = this
    if (
      !buffer ||
      audio.paused ||
      audio.seeking ||
      audio.ended ||
      audio.currentTime >= buffer.duration
    )
      return
    const context = this.output.context
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(this.output)
    const offset = audio.currentTime
    this.anchor = context.currentTime - offset
    node.start(0, offset)
    this.source = node
  }

  dispose() {
    this.listeners.abort()
    this.set()
  }
}
