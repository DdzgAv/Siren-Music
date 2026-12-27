<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { usePlayerStore } from '@/stores/player'
import { useMixPage } from '@/composables/useMixPage'
import { useSharedKaraoke } from '@/composables/useSharedKaraoke'
import { formatDuration } from '@/utils/format'
import KaraokeConsole from '@/components/karaoke/KaraokeConsole.vue'
import MixSlider from '@/components/karaoke/MixSlider.vue'

const player = usePlayerStore()
const leaving = ref(false)
const openMix = useMixPage()
const live = reactive(
  useSharedKaraoke((take) => {
    if (!leaving.value) openMix(take)
  }),
)
function seek(event: Event) {
  live.send('seek', { position: Number((event.target as HTMLInputElement).value) })
}
function warn(event: BeforeUnloadEvent) {
  if (live.capture.phase !== 'idle' || live.capture.preview?.unsaved) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(() => window.addEventListener('beforeunload', warn))
onBeforeUnmount(() => window.removeEventListener('beforeunload', warn))
onBeforeRouteLeave(async () => {
  if (live.capture.phase === 'stopping') return false
  leaving.value = true
  await live.capture.finish()
  if (
    live.capture.preview?.unsaved &&
    !window.confirm('混音未能保存，离开将丢失录音，确认离开？')
  ) {
    leaving.value = false
    return false
  }
})
</script>

<template>
  <section class="karaoke" @keydown.stop>
    <header class="karaoke-top">
      <h1 class="page-label">Live / K 歌</h1>
      <RouterLink class="archive" to="/recordings">我的录音</RouterLink>
      <RouterLink :to="player.current ? '/karaoke' : '/library'"
        >返回{{ player.current ? ' K 歌' : '曲库' }} ×</RouterLink
      >
    </header>
    <div class="live-stage">
      <section class="desk">
        <div class="label">
          <span>共享伴唱</span
          ><b>{{ live.active ? '已连接' : live.pending ? '等待授权' : '未连接' }}</b>
        </div>
        <h2>{{ live.title || '连接授权音源' }}</h2>
        <template v-if="!live.active">
          <div class="step">
            <strong>01</strong>
            <div>
              <button
                class="btn"
                :disabled="live.pending"
                @click="live.opened ? live.focus() : live.open()"
              >
                {{ live.opened ? '查看音源页' : '打开授权音源页' }}
              </button>
              <button
                v-if="live.opened && live.currentLocal && !live.title"
                class="btn btn--ghost"
                @click="live.useLocal"
              >
                使用当前曲库歌曲
              </button>
            </div>
          </div>
          <div class="step">
            <strong>02</strong>
            <div>
              <button class="btn" :disabled="!live.title || live.pending" @click="live.start">
                {{ live.pending ? '等待授权…' : '共享标签页音频' }}
              </button>
            </div>
          </div>
        </template>
        <template v-else>
          <div class="timeline">
            {{ formatDuration(live.position) }}
            <input
              aria-label="伴唱进度"
              type="range"
              min="0"
              step="0.1"
              :max="live.duration"
              :value="live.position"
              @input="seek"
            />
            {{ formatDuration(live.duration) }}
          </div>
          <button class="btn" @click="live.send(live.playing ? 'pause' : 'play')">
            {{ live.playing ? '暂停伴唱' : '播放伴唱' }}
          </button>
          <button class="btn btn--ghost" @click="live.stop">停止共享</button>
          <div class="mode">
            <strong>{{ live.ai ? '本机 Demucs 伴奏' : '实时消音' }}</strong>
            <div class="track-mode" role="group" aria-label="音轨模式">
              <button :aria-pressed="!live.strength" @click="live.strength = 0">原唱</button>
              <button :aria-pressed="!!live.strength" @click="live.strength = 1">伴奏</button>
            </div>
            <MixSlider v-if="!live.ai" v-model="live.strength" label="消音强度" />
          </div>
        </template>
        <p v-if="live.error" role="alert">{{ live.error }}</p>
      </section>
      <KaraokeConsole
        v-model:backing-volume="live.volume"
        live
        :mic="live.mic"
        :capture="live.capture"
        :leaving="leaving"
        :has-backing="live.active"
        :ai-active="false"
        :separating="false"
        @record="live.record"
        @submit="live.submit"
        @reset="live.reset"
        @preview="live.send('pause')"
      />
    </div>
  </section>
</template>

<style scoped src="@/styles/karaoke/stage.css"></style>
<style scoped>
.live-stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(280px, 26vw, 380px);
  gap: var(--gap);
}
.desk {
  width: min(100%, 700px);
  margin: clamp(10px, 7vh, 90px) auto;
  min-width: 0;
}
.label,
.timeline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  gap: 16px;
}
.label {
  border-top: 3px solid;
  padding-top: 12px;
}
.label b {
  background: var(--ink);
  color: white;
  padding: 3px 10px;
  font-weight: 500;
}
h2 {
  font-size: clamp(26px, 4vw, 56px);
  margin: 26px 0 12px;
  line-height: 1.2;
  overflow-wrap: anywhere;
}
p {
  color: var(--steel);
  font-size: 13px;
  line-height: 1.8;
}
.step,
.mode {
  border-top: 1px solid var(--line);
  padding: 22px 0 6px;
  margin-top: 24px;
}
.step {
  display: flex;
  gap: 24px;
}
.step strong {
  font: 700 26px var(--font-display);
}
.btn {
  margin: 0 10px 6px 0;
}
.btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.timeline {
  margin: 36px 0 24px;
  font-variant-numeric: tabular-nums;
}
.timeline input {
  flex: 1;
  min-width: 0;
  accent-color: var(--ink);
}
.mode strong {
  display: block;
  margin-bottom: 14px;
}
[role='alert'] {
  color: #b21c30;
}
@media (max-width: 1024px) {
  .live-stage {
    grid-template-columns: minmax(0, 1fr);
  }
  .desk {
    margin: 12px auto;
  }
}
</style>
