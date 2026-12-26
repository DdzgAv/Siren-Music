import { afterEach, describe, expect, it, vi } from 'vitest'
import { recordingFileName } from '@/adapters/audio/recording'
import { useKaraokeRecording } from '@/composables/useKaraokeRecording'
import type { Track } from '@/core/source/types'
import { saveRecording } from '@/services/recording-db'

vi.mock('@/services/recording-db', () => ({ saveRecording: vi.fn() }))

const track: Track = {
  id: 'local:sample',
  sourceId: 'local',
  nativeId: 'sample',
  title: '样曲',
  artist: '测试',
  album: '',
  duration: 60,
  format: 'wav',
}

class TestRecorder extends EventTarget {
  static latest: TestRecorder
  static isTypeSupported(type: string) {
    return type === 'audio/mp4'
  }
  state = 'inactive'
  mimeType: string

  constructor(_stream: MediaStream, options: MediaRecorderOptions) {
    super()
    this.mimeType = options.mimeType ?? ''
    TestRecorder.latest = this
  }
  start() {
    this.state = 'recording'
  }
  stop = vi.fn(() => {
    this.state = 'inactive'
  })
  flush(text: string) {
    const event = Object.assign(new Event('dataavailable'), { data: new Blob([text]) })
    this.dispatchEvent(event)
    this.dispatchEvent(new Event('stop'))
  }
}

function setup() {
  vi.stubGlobal('MediaRecorder', TestRecorder)
  const url = URL
  vi.stubGlobal(
    'URL',
    Object.assign(class extends url {}, {
      createObjectURL: vi.fn(() => 'blob:recording'),
      revokeObjectURL: vi.fn(),
    }),
  )
  const capture = useKaraokeRecording()
  capture.start({} as MediaStream, track, 'mix')
  return capture
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('K 歌录音', () => {
  it('等待最终数据和数据库提交，连续停止只调用底层录制器一次', async () => {
    let commit!: () => void
    const saving = new Promise<void>((resolve) => {
      commit = resolve
    })
    vi.mocked(saveRecording).mockReturnValueOnce(saving)
    const capture = setup()
    const first = capture.finish()
    const second = capture.finish()
    expect(TestRecorder.latest.stop).toHaveBeenCalledTimes(1)
    expect(capture.phase.value).toBe('stopping')
    expect(saveRecording).not.toHaveBeenCalled()

    TestRecorder.latest.flush('final')
    await Promise.resolve()
    expect(saveRecording).toHaveBeenCalledWith({
      info: expect.objectContaining({ title: '样曲', mode: 'mix', mimeType: 'audio/mp4', size: 5 }),
      audio: expect.any(Blob),
    })
    expect(capture.preview.value).toBeUndefined()
    commit()
    await Promise.all([first, second])
    expect(capture.phase.value).toBe('idle')
    expect(capture.preview.value).toEqual({
      url: 'blob:recording',
      fileName: 'K歌-样曲.m4a',
      unsaved: false,
    })
    capture.dispose()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:recording')
  })

  it('保存失败时保留可下载的预览', async () => {
    vi.mocked(saveRecording).mockRejectedValueOnce(new Error('quota'))
    const capture = setup()
    const finished = capture.finish()
    TestRecorder.latest.flush('audio')
    await finished
    expect(capture.preview.value?.unsaved).toBe(true)
    expect(capture.message.value).toContain('请下载')
    capture.dispose()
  })

  it('空录音不会写入录音库', async () => {
    const capture = setup()
    const finished = capture.finish()
    TestRecorder.latest.flush('')
    await finished
    expect(saveRecording).not.toHaveBeenCalled()
    expect(capture.preview.value).toBeUndefined()
    expect(capture.message.value).toContain('没有录到有效音频')
  })

  it('用实际编码格式生成文件名并清除路径字符', () => {
    expect(recordingFileName('a/b:c', 'audio/webm;codecs=opus')).toBe('K歌-a_b_c.webm')
    expect(recordingFileName('', 'audio/ogg')).toBe('K歌-未命名.ogg')
  })
})
