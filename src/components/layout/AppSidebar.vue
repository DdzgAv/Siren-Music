<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useLibraryStore } from '@/stores/library'
import { usePlaylistStore } from '@/stores/playlist'
import { useNotice } from '@/composables/useNotice'

type TabId = 'playlists' | 'favorites' | 'folders'

const route = useRoute()
const library = useLibraryStore()
const playlist = usePlaylistStore()
const { notify } = useNotice()

const tab = ref<TabId>('playlists')
const tabs: Array<{ id: TabId; label: string }> = [
  { id: 'playlists', label: '歌单' },
  { id: 'favorites', label: '收藏' },
  { id: 'folders', label: '文件夹' },
]
</script>

<template>
  <aside class="sidebar">
    <div class="segmented" role="tablist" aria-label="曲库分类">
      <button
        v-for="item in tabs"
        :key="item.id"
        class="seg"
        :class="{ 'is-active': tab === item.id }"
        type="button"
        role="tab"
        :aria-selected="tab === item.id"
        @click="tab = item.id"
      >
        {{ item.label }}
      </button>
    </div>

    <div v-if="tab === 'playlists'" class="pane">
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

        <button class="menu-item" type="button" @click="notify('最近添加将在 M2 接入')">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="6.5" />
            <path d="M10 6v4.5l3 1.8" />
          </svg>
          <span class="label">最近添加</span>
        </button>
      </nav>

      <div class="block">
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
      </div>
    </div>

    <div v-else-if="tab === 'favorites'" class="pane">
      <p class="empty">还没有收藏</p>
      <p class="muted">在播放条点 ♡ 收藏歌曲，M2 接入。</p>
    </div>

    <div v-else class="pane">
      <p v-if="library.folders.length === 0" class="empty">未添加文件夹</p>
      <ul v-else class="list">
        <li v-for="folder in library.folders" :key="folder" class="list-item">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 6h5l1.5 2H17v7H3z" />
          </svg>
          <span class="label">{{ folder }}</span>
        </li>
      </ul>
    </div>

    <RouterLink class="settings" to="/settings">设置</RouterLink>
  </aside>
</template>

<style scoped>
.sidebar {
  position: sticky;
  top: 76px;
  display: flex;
  flex-direction: column;
  width: 232px;
  height: calc(100vh - 76px);
  padding: 20px 14px 96px;
  border-right: 1px solid var(--line);
  background: var(--soft);
}

.segmented {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border: 1px solid var(--ink);
}

.seg {
  height: 28px;
  border-right: 1px solid var(--ink);
  color: var(--steel);
  font-size: 11px;
  letter-spacing: 0.08em;
  transition:
    background 0.12s ease,
    color 0.12s ease;
}

.seg:last-child {
  border-right: 0;
}

.seg:hover {
  color: var(--ink);
}

.seg.is-active {
  background: var(--ink);
  color: #fff;
}

.pane {
  display: flex;
  flex-direction: column;
  gap: 22px;
  margin-top: 20px;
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
  height: 34px;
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

.block-label {
  margin: 0 0 8px;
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
  padding: 10px;
  border: 1px dashed var(--line);
  color: #9ca3af;
  font-size: 11px;
}

.muted {
  margin: 0;
  padding: 0 10px;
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
  height: 30px;
  padding: 0 10px;
  color: var(--steel);
}

.dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  background: var(--accent);
}

.settings {
  margin-top: auto;
  padding: 12px 10px 0;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 0.08em;
  transition: color 0.12s ease;
}

.settings:hover {
  color: var(--ink);
}
</style>
