<script setup lang="ts">
import { computed } from 'vue'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { useLocalNavigation } from '@/composables/useLocalNavigation'
import NoneCanvas from './NoneCanvas.vue'
import TrackList from './TrackList.vue'
import FolderIcon from './FolderIcon.vue'

defineProps<{ showScan: boolean; scanned: number }>()
defineEmits<{ remove: [id: string]; refresh: [] }>()
const library = useLibraryStore()
const player = usePlayerStore()
const { rows, active, roots, visit, toggle, move, canBack, canForward } = useLocalNavigation()
const scanning = computed(() => library.status === 'scanning')
</script>

<template>
  <div class="local-layout">
    <aside class="local-side">
      <TransitionGroup tag="div" name="branch" class="entries">
        <div
          v-for="{ group, depth, open } in rows"
          :key="group.key"
          class="entry"
          :style="{ marginLeft: Math.min(depth * 12, 72) + 'px' }"
          :class="{ active: !showScan && active?.key === group.key }"
        >
          <button
            class="choose"
            :title="group.name"
            :aria-pressed="!showScan && active?.key === group.key"
            @click="visit(group.key)"
          >
            <FolderIcon />
            <span class="label">{{ group.name }}</span>
          </button>
          <button
            v-if="group.children.size"
            class="expand"
            :aria-expanded="open"
            :aria-label="(open ? '收起' : '展开') + group.name"
            @click="toggle(group.key)"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m2 5 6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.4" />
            </svg>
          </button>
        </div>
      </TransitionGroup>
    </aside>
    <div class="local-main">
      <div class="tools">
        <button type="button" aria-label="后退" :disabled="!canBack || scanning" @click="move(-1)">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m13 4-6 6 6 6" /></svg>
        </button>
        <button
          type="button"
          aria-label="前进"
          :disabled="!canForward || scanning"
          @click="move(1)"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4 6 6-6 6" /></svg>
        </button>
        <button
          v-if="roots.size"
          class="refresh"
          :disabled="scanning || library.needsAccess"
          :title="library.needsAccess ? '请先恢复访问' : '重新扫描已导入的文件夹'"
          @click="$emit('refresh')"
        >
          刷新
        </button>
        <slot />
      </div>
      <Transition name="detail">
        <div v-if="showScan || !active" key="blank" class="blank">
          <NoneCanvas />
          <div v-if="showScan" role="status" class="scan-toast">
            <template v-if="scanning && !scanned">正在扫描本地音乐</template>
            <template v-else>
              {{ scanning ? '已扫描' : '扫描完毕 共' }}
              <strong :key="scanned">{{ scanned }}</strong> 首
            </template>
          </div>
        </div>
        <div v-else :key="active.key" class="detail">
          <header>
            <FolderIcon />
            <h2>{{ active.name }}</h2>
          </header>
          <TrackList
            :tracks="active.tracks"
            local
            swipe-delete
            @play="player.playQueue(active.tracks, $event)"
            @delete-track="$emit('remove', $event)"
          />
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.local-layout {
  display: grid;
  grid-template-columns: clamp(212px, 22%, 300px) minmax(0, 1fr);
  gap: clamp(24px, 4vw, 72px);
  margin-top: 6px;
  align-items: start;
}
.local-side {
  position: sticky;
  top: 12px;
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 278px);
  min-height: 140px;
}
.entries {
  position: relative;
  overflow: auto;
  scrollbar-width: thin;
  background: #f7f9fa;
}
.entry {
  display: flex;
  padding: 1px;
  margin: 2px 6px;
}
.entry:hover {
  background: #edf1f4;
}
.entry.active {
  box-shadow: inset 0 0 0 1px var(--steel);
  background: #eaf0f3;
}
.choose {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  text-align: left;
  padding: 0 10px;
  min-height: 40px;
  font-weight: 600;
  font-size: 13px;
}
.choose svg {
  width: 19px;
  flex: none;
}
.label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.expand {
  display: grid;
  place-items: center;
  width: 34px;
  color: var(--steel);
}
.expand:hover {
  color: var(--ink);
  background: var(--line);
}
.expand svg {
  width: 13px;
}
.expand[aria-expanded='true'] svg {
  transform: rotate(180deg);
}
.local-main {
  position: relative;
  min-width: 0;
  text-align: center;
}
.tools {
  display: flex;
  align-items: center;
  height: 38px;
}
.tools button {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  color: var(--steel);
}
.tools button:disabled {
  opacity: 0.3;
  cursor: default;
}
.tools svg {
  width: 18px;
  stroke: currentColor;
  fill: none;
  stroke-width: 1.5;
}
.tools .refresh {
  width: auto;
  margin-left: auto;
  padding: 0 16px;
  font-size: 12px;
}
.tools :slotted(.import-wrap) {
  margin-left: auto;
}
.tools .refresh + :slotted(.import-wrap) {
  margin-left: 0;
}
.blank {
  position: relative;
  height: max(200px, calc(100dvh - 316px));
}
.scan-toast {
  position: absolute;
  bottom: 14%;
  left: 50%;
  width: min(230px, 80%);
  transform: translateX(-50%) rotate(-3deg);
  color: white;
  background: var(--ink);
  font-size: 12px;
  line-height: 30px;
  font-variant-numeric: tabular-nums;
}
.scan-toast::before,
.scan-toast::after {
  content: '';
  position: absolute;
  inset: 5px;
  border-inline: 2px solid white;
  height: 2px;
}
.scan-toast::after {
  top: auto;
}
.scan-toast strong {
  display: inline-block;
}
@media (prefers-reduced-motion: no-preference) {
  .branch-move,
  .branch-enter-active,
  .branch-leave-active,
  .expand svg {
    transition:
      transform 0.18s ease,
      opacity 0.18s ease;
  }
  .branch-leave-active {
    position: absolute;
    pointer-events: none;
  }
  .branch-enter-from,
  .branch-leave-to {
    opacity: 0;
    transform: translateY(-6px);
  }
  .detail-enter-active,
  .detail-leave-active {
    transition:
      opacity 0.15s ease,
      transform 0.15s ease,
      filter 0.15s ease;
  }
  .detail-leave-active {
    position: absolute;
    inset: 38px 0 auto;
    pointer-events: none;
  }
  .detail-enter-from,
  .detail-leave-to {
    opacity: 0;
    transform: scale(0.98);
    filter: blur(2px);
  }
  .scan-toast strong {
    animation: pop 0.12s ease-out;
  }
  @keyframes pop {
    from {
      transform: translateY(-2px);
    }
  }
}
header {
  display: grid;
  justify-items: center;
  padding: 0 0 4px;
}
header svg {
  width: 108px;
  height: 96px;
  object-fit: contain;
}
h2 {
  max-width: 100%;
  overflow-wrap: anywhere;
  margin: 16px 0 8px;
  font-size: 20px;
}
@media (min-width: 741px) and (min-height: 620px) {
  .detail {
    max-height: calc(100dvh - 316px);
    overflow-y: auto;
    scrollbar-width: thin;
  }
}
@media (max-width: 740px) {
  .local-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  .local-side {
    position: static;
    min-height: 0;
    max-height: 180px;
  }
  .blank {
    height: 250px;
  }
  header svg {
    width: 66px;
    height: 60px;
  }
  header {
    padding-top: 12px;
  }
  h2 {
    margin-top: 10px;
    font-size: 16px;
  }
}
</style>
