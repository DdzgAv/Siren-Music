import { createApp } from 'vue'
import { createPinia } from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'
import App from '@/App.vue'
import router from '@/router'
import { restoreSources } from '@/composables/useSources'
import { registerBuiltinSources } from '@/sources'
import '@/styles/main.css'

// 音源标签页不挂载主播放器，避免恢复队列、抢占快捷键或覆盖播放快照。
if (location.pathname === '/karaoke/source') {
  void import('@/views/AuthorizedAudioView.vue').then(({ default: view }) =>
    createApp(view).mount('#app'),
  )
} else {
  const app = createApp(App)
  const pinia = createPinia()

  pinia.use(piniaPluginPersistedstate)
  app.use(pinia)
  app.use(router)

  registerBuiltinSources()
  restoreSources()

  app.mount('#app')
}
