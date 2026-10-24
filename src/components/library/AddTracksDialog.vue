<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLibraryStore } from '@/stores/library'
import { usePlaylistStore } from '@/stores/playlist'

const props = defineProps<{ open: boolean; playlistId: string | null }>()
const emit = defineEmits<{ close: [] }>()

const library = useLibraryStore()
const playlist = usePlaylistStore()

const query = ref('')
const selected = ref<Set<string>>(new Set())

const target = computed(() =>
  props.playlistId ? playlist.playlists.find((item) => item.id === props.playlistId) : undefined,
)

const candidates = computed(() => {
  const existing = new Set(target.value?.trackIds ?? [])
  const keyword = query.value.trim().toLowerCase()
  return library.tracks.filter((track) => {
    if (existing.has(track.id)) return false
    if (!keyword) return true
    return (
      track.title.toLowerCase().includes(keyword) ||
      track.artist.toLowerCase().includes(keyword) ||
      track.album.toLowerCase().includes(keyword)
    )
  })
})

watch(
  () => props.open,
  (open) => {
    if (open) {
      query.value = ''
      selected.value = new Set()
    }
  },
)

function toggle(id: string) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}

function confirm() {
  if (!props.playlistId || selected.value.size === 0) {
    emit('close')
    return
  }
  playlist.addTracks(props.playlistId, [...selected.value])
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="overlay" @click.self="emit('close')">
      <section class="dialog" role="dialog" aria-modal="true" @keydown.esc="emit('close')">
        <header class="head">
          <div>
            <p class="label">ADD TRACKS</p>
            <h2 class="title">{{ target?.name ?? '选择歌曲' }}</h2>
          </div>
          <button class="close" type="button" aria-label="关闭" @click="emit('close')">×</button>
        </header>

        <label class="search">
          <input v-model="query" type="search" placeholder="筛选歌曲、艺术家、专辑" />
        </label>

        <p v-if="candidates.length === 0" class="empty">
          {{
            library.tracks.length === 0 ? '曲库是空的，先去「本地管理」导入' : '没有可添加的歌曲'
          }}
        </p>

        <ul v-else class="list">
          <li v-for="track in candidates" :key="track.id" class="item">
            <label class="check">
              <input type="checkbox" :checked="selected.has(track.id)" @change="toggle(track.id)" />
              <span class="box" aria-hidden="true"></span>
              <span class="meta">
                <span class="name">{{ track.title }}</span>
                <span class="sub">{{ track.artist }} · {{ track.album }}</span>
              </span>
            </label>
          </li>
        </ul>

        <footer class="foot">
          <span class="count">已选 {{ selected.size }} 首</span>
          <div class="actions">
            <button class="btn btn--ghost" type="button" @click="emit('close')">取消</button>
            <button class="btn" type="button" :disabled="selected.size === 0" @click="confirm">
              添加
            </button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgb(17 24 39 / 35%);
}

.dialog {
  display: flex;
  flex-direction: column;
  width: min(560px, 100%);
  max-height: min(680px, calc(100vh - 48px));
  border: 1px solid var(--line);
  background: var(--bg);
  box-shadow: 0 24px 64px rgb(17 24 39 / 18%);
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px 20px 0;
}

.label {
  margin: 0;
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.18em;
  color: var(--muted);
}

.title {
  margin: 4px 0 0;
  font-size: 18px;
}

.close {
  width: 28px;
  height: 28px;
  color: var(--muted);
  font-size: 18px;
  line-height: 1;
}

.search {
  padding: 16px 20px 10px;
}

.search input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border: 1px solid var(--line);
  outline: 0;
  background: var(--soft);
  font-size: 12px;
}

.search input:focus {
  border-color: var(--ink);
  background: #fff;
}

.empty {
  margin: 0;
  padding: 24px 20px 8px;
  color: var(--muted);
  font-size: 12px;
}

.list {
  flex: 1;
  margin: 0;
  padding: 4px 8px 8px;
  overflow-y: auto;
  list-style: none;
}

.item {
  border-bottom: 1px solid var(--line);
}

.check {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  cursor: pointer;
}

.check input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.box {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  border: 1px solid var(--steel);
}

.check input:checked + .box {
  border-color: var(--ink);
  background: var(--ink);
}

.meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.name {
  overflow: hidden;
  font-size: 13px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sub {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 20px;
  border-top: 1px solid var(--line);
}

.count {
  font-size: 11px;
  color: var(--muted);
}

.actions {
  display: flex;
  gap: 10px;
}

.actions .btn {
  height: 34px;
}

.actions .btn:disabled {
  cursor: default;
  opacity: 0.45;
}

.actions .btn:disabled:hover {
  background: var(--ink);
  color: #fff;
}
</style>
