<script setup lang="ts">
import { useTrackWindow } from '@/composables/useTrackWindow'
import { qualityLabel } from '@/sources/local/quality'
import { ref } from 'vue'
import type { Track } from '@/core/source/types'
import { formatDuration, formatFileSize } from '@/utils/format'

const props = withDefaults(
  defineProps<{ tracks: Track[]; local?: boolean; removable?: boolean; swipeDelete?: boolean }>(),
  { removable: false, swipeDelete: false },
)

const emit = defineEmits<{
  play: [index: number]
  remove: [index: number]
  deleteTrack: [id: string]
}>()

const dragIndex = ref(-1)
const dragX = ref(0)
const removingIndex = ref(-1)

const { items, style, focused, navigate } = useTrackWindow(props, dragIndex, removingIndex)

let startX = 0
let startY = 0
let rowWidth = 1
let moved = false
let suppressUntil = 0

function onPointerDown(event: PointerEvent, index: number) {
  if (!props.swipeDelete || removingIndex.value !== -1) return
  if (event.pointerType === 'mouse' && event.button !== 0) return

  const target = event.target as HTMLElement | null
  if (target?.closest('button')) return

  dragIndex.value = index
  dragX.value = 0
  startX = event.clientX
  startY = event.clientY
  rowWidth = (event.currentTarget as HTMLElement).clientWidth || 1
  moved = false
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent, index: number) {
  if (dragIndex.value !== index) return

  const dx = event.clientX - startX
  const dy = event.clientY - startY

  if (!moved) {
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
    // 竖向滑动优先让页面滚动
    if (Math.abs(dy) > Math.abs(dx)) {
      dragIndex.value = -1
      return
    }
    moved = true
  }

  if (dx >= 0) {
    dragX.value = 0
    return
  }

  event.preventDefault()
  dragX.value = Math.max(dx, -rowWidth)
}

function finishDrag(index: number, cancelled = false) {
  if (dragIndex.value !== index) return

  const shouldDelete = !cancelled && Math.abs(dragX.value) > rowWidth / 2
  dragIndex.value = -1

  if (!shouldDelete) {
    dragX.value = 0
    if (moved) suppressUntil = Date.now() + 250
    return
  }

  dragX.value = 0
  const id = props.tracks[index]?.id
  if (!id) return
  removingIndex.value = index
  suppressUntil = Date.now() + 500

  setTimeout(() => {
    removingIndex.value = -1
    emit('deleteTrack', id)
  }, 320)
}

function onPointerUp(_event: PointerEvent, index: number) {
  finishDrag(index)
}

function onPointerCancel(_event: PointerEvent, index: number) {
  finishDrag(index, true)
}

function onRowClick(index: number) {
  if (Date.now() < suppressUntil) return
  emit('play', index)
}

function rowStyle(index: number) {
  if (dragIndex.value !== index) return undefined
  const ratio = Math.min(Math.abs(dragX.value) / rowWidth, 1)
  return {
    transform: `translateX(${dragX.value}px)`,
    opacity: String(1 - ratio * 0.6),
  }
}
</script>

<template>
  <div
    ref="list"
    class="rows"
    :class="{ local }"
    :style="style"
    :data-total="local ? tracks.length : undefined"
  >
    <div
      v-for="{ track, index, top } in items"
      :style="top ? { position: 'absolute', width: '100%', top } : undefined"
      :key="track.id"
      class="swipe-shell"
      :class="{ 'is-removing': removingIndex === index }"
    >
      <div
        class="row"
        :class="{ 'is-dragging': dragIndex === index }"
        :style="rowStyle(index)"
        role="button"
        tabindex="0"
        :data-index="local ? index : undefined"
        @focus="focused = index"
        @blur="focused = -1"
        @keydown="navigate($event, index)"
        :title="swipeDelete ? '向左拖动删除' : undefined"
        @pointerdown="onPointerDown($event, index)"
        @pointermove="onPointerMove($event, index)"
        @pointerup="onPointerUp($event, index)"
        @pointercancel="onPointerCancel($event, index)"
        @click="onRowClick(index)"
        @keydown.enter="$emit('play', index)"
      >
        <span class="idx">{{ index + 1 }}</span>
        <span class="song">
          <span v-if="!local" class="cover">
            <img v-if="track.coverUrl" :src="track.coverUrl" alt="" loading="lazy" />
            <span v-else class="cover-ph">{{ track.format.slice(0, 3).toUpperCase() }}</span>
          </span>
          <span class="names">
            <span class="name">{{ track.title }}</span>
            <span v-if="local" class="sub">
              <strong>{{ track.format.toUpperCase() }}</strong>
              {{ qualityLabel(track) || (track.fileSize ? formatFileSize(track.fileSize) : '') }}
            </span>
            <span v-else class="sub">
              {{ track.format.toUpperCase() }}
              <template v-if="track.fileSize"> · {{ formatFileSize(track.fileSize) }}</template>
            </span>
          </span>
        </span>
        <span class="cell">{{ track.artist }}</span>
        <span v-if="!local" class="cell">{{ track.album }}</span>
        <span class="time">{{ formatDuration(track.duration) }}</span>

        <button
          v-if="removable"
          class="remove"
          type="button"
          aria-label="移出列表"
          @click.stop="$emit('remove', index)"
        >
          ×
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rows {
  display: flex;
  flex-direction: column;
}

.swipe-shell {
  position: relative;
  max-height: 96px;
  overflow: hidden;
  background: transparent;
  transition: max-height 0.28s ease 0.08s;
}

.swipe-shell.is-removing {
  max-height: 0;
}

.row {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 40px minmax(0, 2.2fr) minmax(0, 1.2fr) minmax(0, 1.2fr) 60px;
  gap: 16px;
  align-items: center;
  width: 100%;
  padding: 7px 12px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
  text-align: left;
  cursor: pointer;
  touch-action: pan-y;
  transition:
    transform 0.2s ease,
    opacity 0.2s ease,
    background 0.12s ease;
}

.row:hover {
  background: var(--soft);
}

.row.is-dragging {
  cursor: grabbing;
  user-select: none;
  transition: background 0.12s ease;
}

.swipe-shell.is-removing .row {
  opacity: 0;
  transform: translateX(-110%);
  transition:
    transform 0.3s ease,
    opacity 0.25s ease;
}

.idx {
  font-family: var(--font-display);
  font-size: 11px;
  color: var(--muted);
}

.song {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.cover {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
}

.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover-ph {
  font-family: var(--font-display);
  font-size: 7px;
  letter-spacing: 0.06em;
  color: #9ca3af;
}

.names {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sub {
  font-size: 10px;
  letter-spacing: 0.06em;
  color: var(--muted);
}

.cell {
  overflow: hidden;
  font-size: 12px;
  color: var(--steel);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.time {
  font-family: var(--font-display);
  font-size: 11px;
  color: var(--muted);
  text-align: right;
}

.remove {
  position: absolute;
  right: 8px;
  top: 50%;
  width: 22px;
  height: 22px;
  color: #9ca3af;
  font-size: 15px;
  line-height: 1;
  opacity: 0;
  transform: translateY(-50%);
}

.row:hover .remove {
  opacity: 1;
}

.row:hover:has(.remove) .time {
  opacity: 0;
}

@media (max-width: 900px) {
  .row {
    grid-template-columns: 32px minmax(0, 2fr) minmax(0, 1.4fr) 50px;
  }

  .row .cell:nth-of-type(2) {
    display: none;
  }
}
.local .row {
  grid-template-columns: 28px minmax(0, 1.55fr) minmax(0, 1fr) 54px;
  gap: 10px;
  padding: 8px 10px;
  border: 0;
}
.local .idx {
  text-align: center;
}
.local .name {
  font-size: 14px;
}
.local .sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  letter-spacing: 0;
  color: var(--steel);
  margin-top: 2px;
}
.local strong {
  display: inline-block;
  margin-right: 5px;
  padding: 0 4px;
  font-size: 9px;
  line-height: 14px;
  background: #f5e9bd;
  color: #695317;
}
.local .time,
.local .cell {
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
}
.local .time {
  font-variant-numeric: tabular-nums;
}
@media (max-width: 550px) {
  .local .row {
    grid-template-columns: 20px minmax(0, 1fr) 44px;
    gap: 6px;
    padding: 8px 0;
  }
  .local .cell {
    grid-column: 2;
    font-size: 11px;
    color: var(--muted);
  }
  .local .time {
    grid-area: 1/3/3/4;
  }
}
</style>
