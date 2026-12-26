<script setup lang="ts">
defineProps<{ label: string; disabled?: boolean }>()
const volume = defineModel<number>({ required: true })
</script>

<template>
  <label :class="{ unavailable: disabled }">
    {{ label }}
    <input
      v-model.number="volume"
      type="range"
      min="0"
      max="1"
      step="0.01"
      :aria-label="label"
      :aria-valuetext="Math.round(volume * 100) + '%'"
      :disabled="disabled"
      :style="{ '--level': volume * 100 + '%' }"
    />
    <span>{{ disabled ? '—' : Math.round(volume * 100) + '%' }}</span>
  </label>
</template>

<style scoped>
label {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) 36px;
  gap: 14px;
  align-items: center;
  min-height: 32px;
  font-size: 13px;
}
span {
  color: var(--steel);
  font: 12px var(--font-display);
  text-align: right;
  font-variant-numeric: tabular-nums;
}
input {
  width: 100%;
  appearance: none;
  margin: 0;
  height: 26px;
  background: linear-gradient(to right, var(--ink) var(--level), var(--line) var(--level)) center /
    100% 3px no-repeat;
  cursor: pointer;
}
input::-webkit-slider-thumb {
  appearance: none;
  width: 7px;
  height: 13px;
  background: var(--ink);
}
.unavailable {
  opacity: 0.45;
}
input:disabled {
  cursor: default;
}
</style>
