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
    <RouterLink class="brand" to="/library">
      <span class="brand-mark" aria-hidden="true"></span>
      <span class="brand-text">HYDROGEN</span>
      <span class="brand-tag">WEB</span>
    </RouterLink>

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

    <div class="tools">
      <label class="search">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        <input type="search" placeholder="搜索歌曲、专辑、艺术家" @keyup.enter="onSearch" />
      </label>
      <RouterLink class="icon-btn" to="/settings" aria-label="设置">
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="2.6" />
          <path
            d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"
          />
        </svg>
      </RouterLink>
    </div>
  </header>
</template>

<style scoped>
.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 24px;
  height: 76px;
  padding: 0 48px;
  border-bottom: 1px solid var(--line);
  background: rgb(255 255 255 / 92%);
  backdrop-filter: blur(10px);
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
}

.brand-mark {
  width: 10px;
  height: 10px;
  background: var(--accent);
}

.brand-text {
  font-family: var(--font-display);
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.brand-tag {
  margin-left: 2px;
  padding: 2px 5px;
  border: 1px solid var(--ink);
  font-family: var(--font-display);
  font-size: 9px;
  letter-spacing: 0.14em;
}

.nav {
  display: flex;
  gap: 28px;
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
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: var(--ink);
}

.tools {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 260px;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--line);
  transition: border-color 0.15s ease;
}

.search:focus-within {
  border-color: var(--ink);
}

.search svg {
  width: 15px;
  height: 15px;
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
  font-size: 12px;
}

.search input::placeholder {
  color: #9ca3af;
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid var(--line);
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.icon-btn:hover {
  background: var(--ink);
  color: #fff;
}

.icon-btn svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
}

@media (max-width: 900px) {
  .topbar {
    grid-template-columns: auto 1fr;
    padding: 0 24px;
  }

  .nav {
    display: none;
  }

  .search {
    width: 180px;
  }
}
</style>
