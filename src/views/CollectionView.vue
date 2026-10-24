<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const label = computed(() => String(route.meta.label ?? 'COLLECTION'))
const title = computed(() => String(route.meta.title ?? '合集'))
</script>

<template>
  <section>
    <p class="page-label">{{ label }}</p>
    <h1 class="page-title">{{ title }}</h1>
    <p class="page-desc">按{{ title }}聚合的视图。</p>

    <div class="panel panel--spaced">
      <p class="panel-title">还没有内容</p>
      <p class="panel-text">导入曲库后，这里会按{{ title }}分组展示。M2 接入曲库后自动出现。</p>
    </div>
  </section>
</template>

<style scoped>
.panel--spaced {
  margin-top: 40px;
}
</style>
