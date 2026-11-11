<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import type { Playlist } from '@/stores/playlist'

const props = defineProps<{ playlist: Playlist; fresh?: boolean }>()

const emit = defineEmits<{
  play: [id: string]
  favorite: [id: string]
  rename: [id: string, name: string]
  cover: [id: string, coverUrl: string]
  remove: [id: string]
}>()

const editing = ref(!props.playlist.name || Boolean(props.fresh))
const draft = ref(props.playlist.name)
const nameInput = ref<HTMLInputElement | null>(null)
const coverInput = ref<HTMLInputElement | null>(null)

watch(
  () => props.playlist.name,
  (name) => {
    if (!editing.value) draft.value = name
  },
)

onMounted(async () => {
  if (!props.playlist.name || props.fresh) {
    await nextTick()
    nameInput.value?.focus()
  }
})

watch(
  () => props.fresh,
  async (fresh) => {
    if (!fresh) return
    editing.value = true
    draft.value = props.playlist.name
    await nextTick()
    nameInput.value?.focus()
  },
)

async function startEdit() {
  editing.value = true
  draft.value = props.playlist.name
  await nextTick()
  nameInput.value?.focus()
  nameInput.value?.select()
}

function commit() {
  if (!editing.value) return
  editing.value = false
  emit('rename', props.playlist.id, draft.value.trim())
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    nameInput.value?.blur()
  } else if (event.key === 'Escape') {
    draft.value = props.playlist.name
    editing.value = false
  }
}

function pickCover() {
  coverInput.value?.click()
}

function onCoverChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    emit('cover', props.playlist.id, String(reader.result || ''))
  }
  reader.readAsDataURL(file)
  input.value = ''
}
</script>

<template>
  <article class="pl-card" :class="{ 'is-fresh': fresh }">
    <div class="pl-card-cover" @click="$emit('play', playlist.id)">
      <img v-if="playlist.coverUrl" :src="playlist.coverUrl" alt="" />
      <span v-else class="pl-card-blank" aria-hidden="true"></span>

      <div class="pl-card-actions" @click.stop>
        <button
          class="pl-card-btn heart"
          :class="{ 'is-on': playlist.favorite }"
          type="button"
          :aria-label="playlist.favorite ? '取消收藏歌单' : '收藏歌单'"
          @click="$emit('favorite', playlist.id)"
        >
          ♥
        </button>
        <button
          class="pl-card-btn"
          type="button"
          aria-label="更换歌单封面"
          @click="pickCover"
        >
          ▣
        </button>
        <button
          class="pl-card-btn remove"
          type="button"
          aria-label="删除歌单"
          @click="$emit('remove', playlist.id)"
        >
          ×
        </button>
      </div>

      <span class="pl-card-count">{{ playlist.trackIds.length }}</span>
    </div>

    <input
      v-if="editing"
      ref="nameInput"
      v-model="draft"
      class="pl-card-name-input"
      type="text"
      maxlength="24"
      placeholder="请输入文本"
      @blur="commit"
      @keydown="onKeydown"
    />
    <span v-else class="pl-card-name" @click.stop="startEdit">
      {{ playlist.name || '请输入文本' }}
    </span>
    <span class="pl-card-meta">{{ playlist.trackIds.length }} 首</span>

    <input ref="coverInput" type="file" accept="image/*" hidden @change="onCoverChange" />
  </article>
</template>

<style scoped>
.pl-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.pl-card-cover {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  border: 1px solid var(--line);
  background: #fff;
  overflow: hidden;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    transform 0.2s ease;
}

.pl-card-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.pl-card-blank {
  width: 100%;
  height: 100%;
  background: #fff;
}

.pl-card-actions {
  position: absolute;
  top: 6px;
  right: 6px;
  display: flex;
  gap: 4px;
}

.pl-card-btn {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line);
  background: rgb(255 255 255 / 92%);
  color: var(--steel);
  font-size: 11px;
  line-height: 1;
}

.pl-card-btn:hover {
  border-color: var(--ink);
  color: var(--ink);
}

.pl-card-btn.heart.is-on {
  border-color: var(--accent);
  color: var(--accent);
}

.pl-card-btn.remove:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.pl-card-count {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 2px 6px;
  background: var(--ink);
  color: #fff;
  font-family: var(--font-display);
  font-size: 9px;
}

.pl-card-name,
.pl-card-name-input {
  width: 100%;
  margin-top: 8px;
}

.pl-card-name {
  overflow: hidden;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
  cursor: text;
}

.pl-card-name-input {
  height: 26px;
  padding: 0 4px;
  border: 1px solid var(--ink);
  outline: 0;
  background: #fff;
  font-size: 12px;
}

.pl-card-name-input::placeholder {
  color: var(--muted);
}

.pl-card-meta {
  overflow: hidden;
  margin-top: 2px;
  color: var(--muted);
  font-size: 10px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.pl-card:hover .pl-card-cover {
  border-color: var(--ink);
  transform: translateY(-2px);
}

.pl-card.is-fresh .pl-card-cover {
  animation: merge-pop 0.42s cubic-bezier(0.22, 0.61, 0.36, 1);
}

@keyframes merge-pop {
  0% {
    opacity: 0;
    transform: scale(0.55) rotate(-5deg);
  }

  65% {
    transform: scale(1.06) rotate(1deg);
  }

  100% {
    opacity: 1;
    transform: scale(1) rotate(0);
  }
}
</style>
