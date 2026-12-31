<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SourceMenu from './SourceMenu.vue'
import brandM from '@/assets/brand-m-mark.png'

const router = useRouter()
const route = useRoute()
const query = ref('')
watch(
  () => route.query.q,
  (value) => {
    query.value = typeof value === 'string' ? value : ''
  },
  { immediate: true },
)

function goHome() {
  void router.push('/library')
}

function onSearch(event: KeyboardEvent) {
  const input = event.target as HTMLInputElement
  const value = input.value.trim()
  if (!value) return
  void router.push({ path: '/search', query: { q: value } })
}
</script>

<template>
  <header class="topbar">
    <button class="logo-frame" type="button" aria-label="返回首页" title="返回首页" @click="goHome">
      <span class="corner tl"></span>
      <span class="corner tr"></span>
      <span class="corner bl"></span>
      <span class="corner br"></span>
      <img class="logo-mark" :src="brandM" alt="" />
    </button>

    <label class="search">
      <span class="sc sc-tl"></span>
      <span class="sc sc-tr"></span>
      <span class="sc sc-bl"></span>
      <span class="sc sc-br"></span>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="m13 13 4 4" />
      </svg>
      <input
        v-model="query"
        aria-label="搜索歌曲"
        type="search"
        placeholder="Search"
        autocapitalize="none"
        spellcheck="false"
        @keyup.enter="onSearch"
      />
    </label>
    <SourceMenu />
  </header>
</template>

<style scoped>
.topbar {
  z-index: 20;
  position: relative;
  display: flex;
  align-items: center;
  gap: 18px;
  height: 76px;
  padding: 0 28px;
  background: rgb(255 255 255 / 92%);
  backdrop-filter: blur(10px);
}

.logo-frame {
  position: relative;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  flex: 0 0 auto;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.logo-mark {
  display: block;
  width: 28px;
  height: auto;
  transition: transform 0.15s ease;
}

.logo-frame:hover .logo-mark {
  transform: scale(1.06);
}

.corner {
  position: absolute;
  width: 10px;
  height: 10px;
  border: 1px solid var(--ink);
}

.tl {
  top: 0;
  left: 0;
  border-right: 0;
  border-bottom: 0;
}

.tr {
  top: 0;
  right: 0;
  border-left: 0;
  border-bottom: 0;
}

.bl {
  bottom: 0;
  left: 0;
  border-right: 0;
  border-top: 0;
}

.br {
  right: 0;
  bottom: 0;
  border-left: 0;
  border-top: 0;
}

.search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 172px;
  height: 26px;
  padding: 0 8px;
  transition: width 0.2s ease;
}

.search:focus-within {
  width: 268px;
}

.sc {
  position: absolute;
  width: 5px;
  height: 5px;
  border: 1px solid var(--ink);
}

.sc-tl {
  top: 0;
  left: 0;
  border-right: 0;
  border-bottom: 0;
}

.sc-tr {
  top: 0;
  right: 0;
  border-left: 0;
  border-bottom: 0;
}

.sc-bl {
  bottom: 0;
  left: 0;
  border-top: 0;
  border-right: 0;
}

.sc-br {
  right: 0;
  bottom: 0;
  border-top: 0;
  border-left: 0;
}

.search svg {
  width: 13px;
  height: 13px;
  flex: 0 0 auto;
  fill: none;
  stroke: var(--muted);
  stroke-width: 1.4;
}

.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  font-family: var(--font-sans);
  font-size: 12px;
  letter-spacing: 0.16em;
  text-transform: none;
}

.search input::placeholder {
  color: var(--ink);
}

@media (max-width: 900px) {
  .topbar {
    padding: 0 16px;
  }

  .search {
    width: 110px;
  }
}

@media (max-width: 640px) {
  .topbar {
    gap: 10px;
    padding: 0 10px;
  }
  .search,
  .search:focus-within {
    min-width: 0;
    flex: 1;
    width: auto;
  }
}
</style>
