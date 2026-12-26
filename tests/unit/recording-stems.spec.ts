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

function setup(onSubmit?: Parameters<typeof useKaraokeRecording>[0]) {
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
  for (const blob of onSubmit ? [voice, backing] : [audio, voice, backing]) {
    let finish!: () => void
    const result = new Promise<Blob>((resolve) => {
      finish = () => resolve(blob)
    })
    vi.mocked(startAudioRecording).mockReturnValueOnce({ stop: finish, result })
  }
  const capture = useKaraokeRecording(onSubmit)
  capture.start(
    {} as MediaStream,
    { id: 'test', sourceId: 'local', title: '样本' } as Track,
    'mix',
    {
      voice: input,
      backing: input,
      original: true,
      levels: () => levels,
    },
  )
  return { capture, stopTrack, audio, voice, backing, levels }
}

describe('录音分轨保存', () => {
  it('提交仅转交两路临时音频，重复提交不重复录制或保存原唱', async () => {
    const submit = vi.fn()
    const { capture, stopTrack, voice, backing, levels } = setup(submit)
    await Promise.all([capture.submit(), capture.submit(), capture.finish()])
    expect(startAudioRecording).toHaveBeenCalledTimes(2)
    expect(stopTrack).toHaveBeenCalledTimes(2)
    expect(saveRecording).not.toHaveBeenCalled()
    expect(submit).toHaveBeenCalledOnce()
    expect(submit).toHaveBeenCalledWith({
      info: expect.objectContaining({ title: '样本', mode: 'mix' }),
      stems: { voice, backing, levels },
      original: true,
    })
    expect(capture.preview.value).toBeUndefined()
    capture.dispose()
  })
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
