<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { usePlayerStore } from '@/stores/player'
import { MODE_LABELS, PLAY_MODES } from '@/core/player/queue'
import { loginOpen, loggedIn, onlineReady, checkHealth } from '@/composables/useKugouAccount'
import { online } from '@/composables/useSources'
import { mixDefaults, resetDefaults } from '@/composables/useMixDefaults'
import AvatarSettings from '@/components/settings/AvatarSettings.vue'
import SourceSettings from '@/components/settings/SourceSettings.vue'
import MixSlider from '@/components/karaoke/MixSlider.vue'
const route = useRoute()
const player = usePlayerStore()
const tabs = [
  ['sources', '音源管理'],
  ['playback', '播放设置'],
  ['karaoke', 'K 歌设置'],
  ['account', '账号与数据'],
]
const active = computed(() => tabs.find((t) => '#' + t[0] === route.hash)?.[0] ?? 'sources')
const volume = computed({ get: () => player.volume, set: (v) => player.setVolume(v) })
const mode = computed({ get: () => player.mode, set: (v) => player.setMode(v) })
</script>
<template>
  <section class="settings" @keydown.stop>
    <h1 class="page-title">设置中心</h1>
    <div class="layout">
      <nav aria-label="设置分类">
        <RouterLink
          v-for="([key, title], i) in tabs"
          :key="key"
          :to="'/settings#' + key"
          :aria-current="key === active ? 'page' : undefined"
          ><span>0{{ i + 1 }}</span
          >{{ title }}</RouterLink
        >
      </nav>
      <article>
        <SourceSettings v-if="active === 'sources'" />
        <template v-else-if="active === 'playback'">
          <div class="heading"><h2>播放设置</h2></div>
          <div class="row">
            <label for="mode">播放模式</label
            ><select id="mode" v-model="mode">
              <option v-for="m in PLAY_MODES" :key="m" :value="m">{{ MODE_LABELS[m] }}</option>
            </select>
          </div>
          <MixSlider label="播放音量" v-model="volume" />
          <h3>播放快捷键</h3>
          <div class="row">播放或暂停 <kbd>Space</kbd></div>
          <div class="row">快退或快进 5 秒 <kbd>← →</kbd></div>
          <div class="row">调节音量 <kbd>↓ ↑</kbd></div>
        </template>
        <template v-else-if="active === 'karaoke'">
          <div class="heading">
            <h2>K 歌设置</h2>
            <button class="btn btn--ghost" @click="resetDefaults">恢复默认</button>
          </div>
          <MixSlider label="人声" v-model="mixDefaults.voice" />
          <MixSlider label="混响" v-model="mixDefaults.reverb" />
          <MixSlider label="延迟" v-model="mixDefaults.delay" />
          <div class="row">录音与伴奏缓存 <RouterLink to="/recordings">我的录音 ↗</RouterLink></div>
        </template>
        <template v-else>
          <div class="heading"><h2>账号与数据</h2></div>
          <AvatarSettings />
          <template v-if="online">
            <div class="row">
              <div>
                <strong>酷狗音乐</strong
                ><small>{{ loggedIn ? '已登录' : onlineReady ? '未登录' : '网关未连接' }}</small>
              </div>
              <div class="actions">
                <button @click="checkHealth">刷新</button>
                <button v-if="!loggedIn" class="btn" @click="loginOpen = true">扫码登录</button>
              </div>
            </div>
          </template>
          <h3>本机数据</h3>
          <div class="row">
            <RouterLink to="/library">我的曲库 ↗</RouterLink
            ><RouterLink to="/recordings">我的录音 ↗</RouterLink>
          </div>
        </template>
      </article>
    </div>
  </section>
</template>
<style scoped>
.settings {
  max-width: 1120px;
  margin: 24px auto 0;
}
.layout {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr);
  gap: clamp(36px, 7vw, 108px);
  margin-top: 40px;
}
nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
nav a {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 14px 18px;
}
nav span,
kbd {
  font: 13px var(--font-display);
  letter-spacing: 0.1em;
}
@media (prefers-reduced-motion: no-preference) {
  nav a {
    transition: transform 150ms ease;
  }
  nav a:is(:hover, :focus-visible) {
    transform: scale(1.035);
  }
}
nav [aria-current='page'] {
  background: var(--ink);
  color: white;
}
article {
  border-top: 3px solid;
  min-width: 0;
  overflow-wrap: anywhere;
}
article :deep(.heading),
article :deep(.row),
article :deep(.actions) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
article :deep(.heading) {
  padding: 20px 0 12px;
}
article :deep(h2) {
  font-size: 24px;
  margin: 0;
}
article :deep(h3) {
  margin: 32px 0 10px;
  font-size: 16px;
}
article :deep(small),
article :deep(p) {
  color: var(--muted);
  font-size: 13px;
}
article :deep(small) {
  display: block;
  margin-top: 4px;
}
article :deep(h3 small) {
  display: inline;
  margin-left: 6px;
}
article :deep(p) {
  margin: 4px 0 18px;
  line-height: 1.85;
}
article :deep(.row) {
  min-height: 68px;
  border-bottom: 1px solid var(--line);
  padding: 14px 0;
}
article :deep(.choice) {
  border: 1px solid var(--line);
  padding: 6px 14px;
  font-size: 13px;
}
article :deep(.choice[aria-pressed='true']) {
  background: var(--soft);
  border-color: transparent;
  font-weight: bold;
}
article :deep(.actions) {
  font-size: 13px;
}
article :deep(button:not(.btn):hover),
article a:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}
article :deep([role='alert']) {
  color: var(--accent);
}
article :deep(label:has(input)) {
  min-height: 66px;
  grid-template-columns: 76px 1fr 40px;
  border-bottom: 1px solid var(--line);
}
select {
  padding: 8px 14px;
  background: white;
  color: inherit;
  border: 1px solid var(--line);
  font: inherit;
}
@media (max-width: 760px) {
  .layout {
    grid-template-columns: 1fr;
    gap: 22px;
    margin-top: 22px;
  }
  nav {
    flex-direction: row;
    overflow: auto;
    padding: 3px;
  }
  nav a {
    white-space: nowrap;
    padding: 10px;
    font-size: 13px;
  }
  nav span {
    display: none;
  }
  article :deep(h2) {
    font-size: 19px;
  }
  article :deep(.btn) {
    padding: 0 10px;
  }
}
</style>
