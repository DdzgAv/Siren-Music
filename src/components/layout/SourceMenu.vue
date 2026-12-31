<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute } from 'vue-router'
import ProfileAvatar from '@/components/common/ProfileAvatar.vue'
import TrackPreview from './TrackPreview.vue'
import { online } from '@/composables/useSources'
import { checkHealth, loggedIn, loginOpen, loginSuccess } from '@/composables/useKugouAccount'
import LoginDialog from '@/components/player/LoginDialog.vue'
const route = useRoute()
const panel = ref('')
const box = ref<HTMLElement>()
const profile = ref<HTMLButtonElement>()
function close() {
  panel.value = ''
}
function outside(e: Event) {
  if (!box.value?.contains(e.target as Node)) close()
}
function escape() {
  profile.value?.focus()
  close()
}
function toggle(id: string) {
  panel.value = panel.value === id ? '' : id
  if (panel.value === 'account' && online) void checkHealth()
}
onMounted(() => {
  document.addEventListener('pointerdown', outside)
  document.addEventListener('focusin', outside)
  if (online) void checkHealth()
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside)
  document.removeEventListener('focusin', outside)
})
watch(() => route.fullPath, close)
</script>
<template>
  <div ref="box" class="controls" @keydown.space.stop @keydown.esc.stop="escape">
    <TrackPreview />
    <button
      ref="profile"
      class="profile"
      aria-label="个人中心"
      :aria-expanded="panel === 'account'"
      @click="toggle('account')"
    >
      <ProfileAvatar />
      <i v-if="loggedIn" />
    </button>
    <div v-if="panel === 'account'" class="pop">
      <RouterLink to="/library#playlists" @click="close">我的歌单</RouterLink>
      <RouterLink to="/library#favorites" @click="close">我的收藏</RouterLink>
      <RouterLink to="/library#local" @click="close">本地曲库</RouterLink>
      <RouterLink to="/recordings" @click="close">我的录音</RouterLink>
      <RouterLink to="/settings#sources" @click="close">音源管理</RouterLink>
      <RouterLink class="line" to="/settings" @click="close">设置中心 <b>↗</b></RouterLink>
    </div>
  </div>
  <LoginDialog :open="loginOpen" @close="loginOpen = false" @success="loginSuccess" />
</template>
<style scoped>
.controls,
.profile,
.pop :is(a, button) {
  display: flex;
  align-items: center;
}
.controls {
  margin-left: auto;
  position: relative;
  gap: 20px;
  font-size: 13px;
}
.profile {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--ink);
  color: white;
  justify-content: center;
  position: relative;
}
i {
  position: absolute;
  bottom: 0;
  right: 0;
  background: #25875b;
  border: 2px solid white;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.pop {
  position: absolute;
  top: 46px;
  right: 0;
  width: 218px;
  padding: 8px 10px;
  background: white;
  border: 1px solid var(--ink);
  box-shadow: 4px 4px #0001;
  max-height: 70vh;
  overflow: auto;
}
.pop :is(a, button) {
  width: 100%;
  padding: 10px;
  justify-content: space-between;
}
.pop a:hover {
  background: var(--soft);
}
.line {
  margin-top: 8px;
  border-top: 1px solid var(--line);
}
@media (max-width: 640px) {
  .controls {
    gap: 10px;
  }
}
</style>
