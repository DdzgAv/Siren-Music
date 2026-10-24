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
      path: '/albums',
      name: 'albums',
      component: () => import('@/views/CollectionView.vue'),
      meta: { label: 'ALBUMS', title: '专辑' },
    },
    {
      path: '/artists',
      name: 'artists',
      component: () => import('@/views/CollectionView.vue'),
      meta: { label: 'ARTISTS', title: '艺术家' },
    },
    {
      path: '/search',
      name: 'search',
      component: () => import('@/views/SearchView.vue'),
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
