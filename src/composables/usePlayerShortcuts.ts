import { onBeforeUnmount, onMounted } from 'vue'
import { usePlayerStore } from '@/stores/player'

function isTyping(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element) return false
  return (
    element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable
  )
}

/**
 * 页面内快捷键：空格播放/暂停，左右快进快退，上下调音量。
 */
export function usePlayerShortcuts(): void {
  const player = usePlayerStore()

  function onKeydown(event: KeyboardEvent) {
    if (isTyping(event.target)) return

    switch (event.code) {
      case 'Space':
        event.preventDefault()
        void player.toggle()
        break
      case 'ArrowRight':
        event.preventDefault()
        player.seek(Math.min(player.progress + 5, player.duration || player.progress + 5))
        break
      case 'ArrowLeft':
        event.preventDefault()
        player.seek(Math.max(player.progress - 5, 0))
        break
      case 'ArrowUp':
        event.preventDefault()
        player.setVolume(player.volume + 0.05)
        break
      case 'ArrowDown':
        event.preventDefault()
        player.setVolume(player.volume - 0.05)
        break
      default:
        break
    }
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
