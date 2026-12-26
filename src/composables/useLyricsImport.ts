import { useNotice } from './useNotice'
import { usePlayerStore } from '@/stores/player'

export function useLyricsImport() {
  const player = usePlayerStore()
  const { notify } = useNotice()
  return async function importLyrics(input?: HTMLInputElement) {
    const file = input?.files?.[0]
    if (!input || !file) return
    input.value = ''
    try {
      await player.importLyrics(file)
    } catch {
      notify('无法读取歌词文件，请重新选择')
    }
  }
}
