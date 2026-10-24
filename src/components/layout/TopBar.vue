<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router'
import { useNotice } from '@/composables/useNotice'

const route = useRoute()
const { notify } = useNotice()

const nav = [
  { to: '/library', label: '曲库' },
  { to: '/albums', label: '专辑' },
  { to: '/artists', label: '艺术家' },
]

function onSearch(event: KeyboardEvent) {
  const input = event.target as HTMLInputElement
  const value = input.value.trim()
  if (value) notify(`搜索「${value}」将在 M2 接入`)
}
</script>

<template>
  <header class="topbar">
    <div class="logo-frame" aria-hidden="true">
      <span class="corner tl"></span>
      <span class="corner tr"></span>
      <span class="corner bl"></span>
      <span class="corner br"></span>
    </div>

    <label class="search">
      <span class="sc sc-tl"></span>
      <span class="sc sc-tr"></span>
      <span class="sc sc-bl"></span>
      <span class="sc sc-br"></span>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="m13 13 4 4" />
      </svg>
      <input type="search" placeholder="SEARCH" @keyup.enter="onSearch" />
    </label>

    <nav class="nav" aria-label="主导航">
      <RouterLink
        v-for="item in nav"
        :key="item.to"
        :to="item.to"
        class="nav-link"
        :class="{ 'is-active': route.path === item.to }"
      >
        {{ item.label }}
      </RouterLink>
    </nav>
  </header>
</template>

<style scoped>
.topbar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 18px;
  height: 76px;
  padding: 0 28px;
  border-bottom: 1px solid var(--line);
  background: rgb(255 255 255 / 92%);
  backdrop-filter: blur(10px);
}

.logo-frame {
  position: relative;
  width: 38px;
  height: 38px;
  flex: 0 0 auto;
}

.logo-frame::after {
  content: '';
  position: absolute;
  inset: 0;
  margin: auto;
  width: 6px;
  height: 6px;
  background: var(--accent);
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
  width: 132px;
  height: 32px;
  padding: 0 10px;
  transition: width 0.2s ease;
}

.search:focus-within {
  width: 250px;
}

.sc {
  position: absolute;
  width: 6px;
  height: 6px;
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
  width: 15px;
  height: 15px;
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
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.search input::placeholder {
  color: var(--ink);
}

.nav {
  position: absolute;
  left: 50%;
  display: flex;
  gap: 34px;
  transform: translateX(-50%);
}

.nav-link {
  position: relative;
  padding: 6px 0;
  font-size: 13px;
  letter-spacing: 0.08em;
  color: var(--muted);
  transition: color 0.15s ease;
}

.nav-link:hover,
.nav-link.is-active {
  color: var(--ink);
}

.nav-link.is-active::after {
  content: '';
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 2px;
  background: var(--ink);
}

@media (max-width: 900px) {
  .topbar {
    padding: 0 16px;
  }

  .search {
    width: 110px;
  }

  .nav {
    position: static;
    margin-left: auto;
    gap: 18px;
    transform: none;
  }
}

@media (max-width: 640px) {
  .search {
    display: none;
  }
}
</style>
