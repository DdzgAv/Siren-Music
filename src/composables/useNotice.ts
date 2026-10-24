import { ref } from 'vue'

const message = ref<string | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined

export function useNotice() {
  function notify(text: string, duration = 2400) {
    message.value = text
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      message.value = null
    }, duration)
  }

  function clear() {
    message.value = null
    if (timer) clearTimeout(timer)
  }

  return { message, notify, clear }
}
