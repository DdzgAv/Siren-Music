<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import RemixEditor from '@/components/karaoke/RemixEditor.vue'
import { consumeTake } from '@/services/karaoke-take'

const take = consumeTake()
const dirty = ref(!!take)
function warn(event: BeforeUnloadEvent) {
  if (!dirty.value) return
  event.preventDefault()
  event.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', warn))
onBeforeUnmount(() => window.removeEventListener('beforeunload', warn))
onBeforeRouteLeave(
  () => !dirty.value || window.confirm('本次混音尚未保存，离开会丢失未保存的内容。确认离开？'),
)
</script>

<template>
  <section class="karaoke" @keydown.space.stop>
    <header class="karaoke-top">
      <h1 class="page-label">Karaoke / Mix</h1>
      <RouterLink class="archive" to="/recordings">我的录音</RouterLink>
      <RouterLink :to="take?.info.sourceId === 'shared' ? '/karaoke/live' : '/karaoke'">
        返回 K 歌 ×
      </RouterLink>
    </header>
    <div v-if="take" class="studio">
      <span class="page-label">录后调音</span>
      <h2 class="page-title">{{ take.info.title }}</h2>
      <p class="page-desc">{{ take.info.artist }} · 双声道 WAV / 16 bit</p>
      <RemixEditor :info="take.info" :take="take" @dirty="dirty = $event" />
    </div>
    <div v-else class="panel">
      <h2>本次调音已结束</h2>
      <p>临时音轨已释放，已保存的混音可在「我的录音」中回放和下载。</p>
      <RouterLink class="btn" to="/recordings">查看我的录音</RouterLink>
    </div>
  </section>
</template>

<style scoped src="@/styles/karaoke/stage.css"></style>
<style scoped>
.studio,
.panel {
  width: min(100%, 920px);
  margin: clamp(12px, 5vh, 70px) auto;
}
.page-title {
  overflow-wrap: anywhere;
  font-size: clamp(30px, 4vw, 54px);
}
.page-desc {
  margin-bottom: 28px;
}
@media (prefers-reduced-motion: no-preference) {
  .studio {
    animation: enter-mix 280ms ease-out;
  }
  @keyframes enter-mix {
    from {
      opacity: 0;
      transform: translateX(16px);
    }
  }
}
</style>
