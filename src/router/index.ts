import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/library' },
    {
      path: '/library',
      name: 'library',
      component: () => import('@/views/LibraryView.vue'),
    },
    {
      path: '/now-playing',
      name: 'now-playing',
      meta: { immersive: true },
      component: () => import('@/views/NowPlayingView.vue'),
    },
    {
      path: '/search',
      name: 'search',
      component: () => import('@/views/SearchView.vue'),
    },
    {
      path: '/karaoke',
      name: 'karaoke',
      meta: { immersive: true, karaoke: true },
      component: () => import('@/views/KaraokeView.vue'),
    },
    {
      path: '/karaoke/mix',
      name: 'karaoke-mix',
      meta: { immersive: true, karaoke: true },
      component: () => import('@/views/KaraokeMixView.vue'),
    },
    {
      path: '/karaoke/live',
      name: 'live-karaoke',
      meta: { immersive: true, karaoke: true },
      component: () => import('@/views/LiveKaraokeView.vue'),
    },
    {
      path: '/recordings',
      name: 'recordings',
      component: () => import('@/views/RecordingsView.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
    },
    { path: '/:pathMatch(.*)*', redirect: '/library' },
  ],
})

export default router
