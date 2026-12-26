import { afterEach, describe, expect, it, vi } from 'vitest'
import { useKaraokeRecording } from '@/composables/useKaraokeRecording'
import { startAudioRecording } from '@/adapters/audio/recording'
import { saveRecording } from '@/services/recording-db'
import type { Track } from '@/core/source/types'

vi.mock('@/services/recording-db', () => ({ saveRecording: vi.fn() }))
vi.mock('@/adapters/audio/recording', () => ({
  startAudioRecording: vi.fn(),
  recordingFileName: () => 'test.webm',
}))

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

function setup() {
  vi.stubGlobal('MediaRecorder', class {})
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:preview', revokeObjectURL: vi.fn() })
  const stopTrack = vi.fn()
  const context = {
    createMediaStreamDestination: () => ({
      stream: { getTracks: () => [{ stop: stopTrack }] },
    }),
  }
  const input = { context, connect: vi.fn(), disconnect: vi.fn() } as unknown as AudioNode
  const levels = { voice: 0, backing: 0, reverb: 0.2, delay: 0.12 }
  const [audio, voice, backing] = ['mix', 'dry', 'instrumental'].map(
    (name) => new Blob([name], { type: 'audio/webm' }),
  )
  for (const blob of [audio, voice, backing]) {
    let finish!: () => void
    const result = new Promise<Blob>((resolve) => {
      finish = () => resolve(blob)
    })
    vi.mocked(startAudioRecording).mockReturnValueOnce({ stop: finish, result })
  }
  const capture = useKaraokeRecording()
  capture.start(
    {} as MediaStream,
    { id: 'test', sourceId: 'local', title: '样本' } as Track,
    'mix',
    {
      voice: input,
      backing: input,
      levels: () => levels,
    },
  )
  return { capture, stopTrack, audio, voice, backing, levels }
}

describe('录音分轨保存', () => {
  it('保留两路静音之前的音频，与现场混音使用同一个 ID，最终释放采集节点', async () => {
    const { capture, stopTrack, audio, voice, backing, levels } = setup()
    await capture.finish()
    expect(stopTrack).toHaveBeenCalledTimes(2)
    expect(saveRecording).toHaveBeenCalledWith({
      info: expect.objectContaining({ id: capture.editableId.value, editable: true }),
      audio,
      stems: { voice, backing, levels },
    })
    expect(capture.editableId.value).toBeTruthy()
    capture.dispose()
  })
  it('空间不足时降级保存现场混音，保留下载且不显示调音入口', async () => {
    const { capture, audio } = setup()
    vi.mocked(saveRecording).mockRejectedValueOnce(new Error('quota'))
    await capture.finish()
    expect(saveRecording).toHaveBeenCalledTimes(2)
    expect(saveRecording).toHaveBeenLastCalledWith({
      info: expect.objectContaining({ mode: 'mix' }),
      audio,
    })
    expect(capture.editableId.value).toBe('')
    expect(capture.message.value).toContain('已保留现场混音')
    expect(capture.preview.value?.unsaved).toBe(false)
    capture.dispose()
  })
})
