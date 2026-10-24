<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router'
import { useLibraryStore } from '@/stores/library'
import { usePlaylistStore } from '@/stores/playlist'
import { useNotice } from '@/composables/useNotice'

const route = useRoute()
const library = useLibraryStore()
const playlist = usePlaylistStore()
const { notify } = useNotice()
</script>

<template>
  <aside class="sidebar">
    <section class="block">
      <p class="block-label">MY MUSIC</p>
      <nav class="menu">
        <RouterLink
          to="/library"
          class="menu-item"
          :class="{ 'is-active': route.path === '/library' }"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 5h14M3 10h14M3 15h9" />
          </svg>
          <span class="label">全部歌曲</span>
          <span class="count">{{ library.trackCount }}</span>
        </RouterLink>

        <button class="menu-item" type="button" @click="notify('收藏将在 M2 接入')">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 16s-6-3.8-6-8a3.2 3.2 0 0 1 6-1.6A3.2 3.2 0 0 1 16 8c0 4.2-6 8-6 8Z" />
          </svg>
          <span class="label">我的收藏</span>
          <span class="count">{{ playlist.favoriteCount }}</span>
        </button>

        <button class="menu-item" type="button" @click="notify('最近添加将在 M2 接入')">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="6.5" />
            <path d="M10 6v4.5l3 1.8" />
          </svg>
          <span class="label">最近添加</span>
        </button>
      </nav>
    </section>

    <section class="block">
      <div class="block-head">
        <p class="block-label">PLAYLISTS</p>
        <button class="add" type="button" aria-label="新建歌单" @click="notify('新建歌单将在 M2 接入')">
          +
        </button>
      </div>

      <p v-if="playlist.playlists.length === 0" class="empty">还没有歌单</p>
      <ul v-else class="list">
        <li v-for="item in playlist.playlists" :key="item.id" class="list-item">
          <span class="dot"></span>
          <span class="label">{{ item.name }}</span>
          <span class="count">{{ item.trackIds.length }}</span>
        </li>
      </ul>
    </section>

    <section class="block">
      <p class="block-label">FOLDERS</p>
      <p v-if="library.folders.length === 0" class="empty">未添加文件夹</p>
      <ul v-else class="list">
        <li v-for="folder in library.folders" :key="folder" class="list-item">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 6h5l1.5 2H17v7H3z" />
          </svg>
          <span class="label">{{ folder }}</span>
        </li>
      </ul>
    </section>
  </aside>
</template>

<style scoped>
.sidebar {
  position: sticky;
  top: 76px;
  display: flex;
  flex-direction: column;
  gap: 28px;
  width: 232px;
  height: calc(100vh - 76px);
  padding: 28px 16px 120px;
  border-right: 1px solid var(--line);
  background: var(--soft);
  overflow-y: auto;
}

.block-label {
  margin: 0 0 10px;
  padding-left: 10px;
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.18em;
  color: var(--muted);
}

.block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-right: 4px;
}

.add {
  width: 22px;
  height: 22px;
  border: 1px solid var(--line);
  background: #fff;
  color: var(--muted);
  font-size: 14px;
  line-height: 1;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.add:hover {
  background: var(--ink);
  color: #fff;
}

.menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 36px;
  padding: 0 10px;
  color: var(--steel);
  text-align: left;
  transition:
    background 0.12s ease,
    color 0.12s ease;
}

.menu-item:hover {
  background: #fff;
  color: var(--ink);
}

.menu-item.is-active {
  background: #fff;
  color: var(--ink);
  box-shadow: inset 2px 0 0 var(--ink);
}

.menu-item svg,
.list-item svg {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.label {
  flex: 1;
  overflow: hidden;
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.count {
  font-family: var(--font-display);
  font-size: 10px;
  color: var(--muted);
}

.empty {
  margin: 0;
  padding: 8px 10px;
  border: 1px dashed var(--line);
  color: #9ca3af;
  font-size: 11px;
}

.list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.list-item {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
  padding: 0 10px;
  color: var(--steel);
}

.dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  background: var(--accent);
}
</style>
