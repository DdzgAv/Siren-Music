<script setup lang="ts">
import { computed } from 'vue'
import { formatDuration } from '@/utils/format'

const position = defineModel<number>({ required: true })
const props = defineProps<{
  label: string
  axis: string
  duration: number
  disabled?: boolean
  full?: boolean
}>()
const percent = computed(() =>
  props.duration ? Math.min(100, (position.value / props.duration) * 100) : 0,
)
const stamp = (value: number) => formatDuration(value).padStart(5, '0')
const display = computed(() => (props.full && !position.value ? '全部' : stamp(position.value)))
</script>

<template>
  <label class="axis-row">
    <span>{{ label }}</span>
    <div class="scale" :style="{ '--point': percent + '%' }">
      <input
        v-model.number="position"
        type="range"
        min="0"
        :max="duration"
        step="0.1"
        :aria-label="label"
        :disabled="disabled || !duration"
        :aria-valuetext="display"
      />
      <small :class="{ shifted: percent > 32 && percent < 68 }">{{ axis }}</small>
      <output>{{ display }}</output>
    </div>
    <time>{{ stamp(duration) }}</time>
  </label>
</template>

<style scoped>
.axis-row {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content;
  align-items: start;
  gap: 10px;
  height: 50px;
  font: 600 13px/22px var(--font-display);
}
.scale {
  position: relative;
}
time {
  color: var(--steel);
  font-variant-numeric: tabular-nums;
}
input {
  display: block;
  appearance: none;
  width: 100%;
  height: 22px;
  margin: 0;
  cursor: pointer;
  background: linear-gradient(90deg, var(--ink) var(--point), #c6cbd0 var(--point)) center / 100%
    4px no-repeat;
}
input:disabled {
  opacity: 0.45;
  cursor: default;
}
input::-webkit-slider-thumb {
  appearance: none;
  height: 14px;
  width: 12px;
  background: var(--ink);
}
input::-moz-range-thumb {
  border: none;
  border-radius: 0;
  height: 14px;
  width: 12px;
  background: var(--ink);
}
small {
  display: block;
  color: var(--muted);
  text-align: center;
  font-size: 11px;
  line-height: 16px;
}
.shifted {
  text-align: left;
}
output {
  position: absolute;
  top: 22px;
  left: clamp(6px, var(--point), calc(100% - 6px));
  transform: translateX(-50%);
  min-width: 49px;
  padding: 0 5px;
  font: 600 11px/18px var(--font-display);
  font-variant-numeric: tabular-nums;
  text-align: center;
  background: var(--ink);
  color: var(--bg);
}
@media (max-width: 450px) {
  .axis-row {
    gap: 6px;
    font-size: 12px;
  }
  small {
    display: none;
  }
}
</style>
