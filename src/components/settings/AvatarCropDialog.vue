<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import { persistAvatar } from '@/composables/useAvatar'
import { cropBounds, type Crop } from '@/utils/avatarCrop'

const props = defineProps<{ file: File }>()
const emit = defineEmits<{ close: [] }>()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const preview = useTemplateRef<HTMLCanvasElement>('preview')
const size = 320
const ready = ref(false)
const error = ref('')
const zoom = ref(1)
const image = new Image()
const url = URL.createObjectURL(props.file)
const pointers = new Map<number, { x: number; y: number }>()
let crop = { x: 0, y: 0, zoom: 1, size: 0 }

function draw(next: Crop) {
  const ctx = canvas.value?.getContext('2d')
  const thumb = preview.value?.getContext('2d')
  if (!ctx || !thumb || !canvas.value) throw Error('无法创建头像预览')
  crop = cropBounds(image.naturalWidth, image.naturalHeight, next)
  zoom.value = crop.zoom
  const half = crop.size / 2
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, size, size)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, crop.x - half, crop.y - half, crop.size, crop.size, 0, 0, size, size)
  thumb.drawImage(canvas.value, 0, 0, thumb.canvas.width, thumb.canvas.height)
}

function reset() {
  draw({ x: image.naturalWidth / 2, y: image.naturalHeight / 2, zoom: 1 })
}

function scale(value: number) {
  if (ready.value) draw({ ...crop, zoom: value })
}

function down(event: PointerEvent) {
  if (event.button !== 0 || !ready.value || pointers.size >= 2) return
  canvas.value?.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
}

function move(event: PointerEvent) {
  const prev = pointers.get(event.pointerId)
  if (!prev || !canvas.value) return
  const x = event.clientX
  const y = event.clientY
  const unit = crop.size / canvas.value.getBoundingClientRect().width
  const other = [...pointers.values()].find((point) => point !== prev)
  let factor = 1
  if (other) {
    const before = Math.hypot(other.x - prev.x, other.y - prev.y)
    if (before > 0) factor = Math.hypot(other.x - x, other.y - y) / before
  }
  draw({
    x: crop.x - ((x - prev.x) * unit) / pointers.size,
    y: crop.y - ((y - prev.y) * unit) / pointers.size,
    zoom: crop.zoom * factor,
  })
  pointers.set(event.pointerId, { x, y })
}

function nudge(event: KeyboardEvent) {
  if (!ready.value) return
  const amount = crop.size / 50
  const offsets: Record<string, number[]> = {
    ArrowLeft: [amount, 0],
    ArrowRight: [-amount, 0],
    ArrowUp: [0, amount],
    ArrowDown: [0, -amount],
  }
  const delta = offsets[event.key]
  if (!delta) return
  event.preventDefault()
  draw({ ...crop, x: crop.x + delta[0], y: crop.y + delta[1] })
}

function confirm() {
  if (!ready.value || !canvas.value) return
  try {
    persistAvatar(canvas.value.toDataURL('image/jpeg', 0.9))
    emit('close')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '保存失败，请重试'
  }
}

onMounted(async () => {
  dialog.value?.showModal()
  image.src = url
  try {
    await image.decode()
    if (!canvas.value) return
    reset()
    ready.value = true
  } catch {
    error.value = '无法读取头像，请更换图片'
  }
})
onBeforeUnmount(() => {
  dialog.value?.close()
  image.removeAttribute('src')
  URL.revokeObjectURL(url)
})
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" aria-labelledby="crop-title" @cancel.prevent="emit('close')" @keydown.stop>
      <header>
        <h2 id="crop-title">裁剪头像</h2>
        <button aria-label="关闭" @click="emit('close')">×</button>
      </header>
      <div v-show="ready" class="stage">
        <canvas
          ref="canvas"
          :width="size"
          :height="size"
          tabindex="0"
          aria-label="拖动或使用方向键移动图片"
          @pointerdown="down"
          @pointermove="move"
          @lostpointercapture="pointers.delete($event.pointerId)"
          @pointerup="pointers.delete($event.pointerId)"
          @pointercancel="pointers.delete($event.pointerId)"
          @wheel.prevent="scale(zoom * Math.exp(-$event.deltaY * 0.002))"
          @keydown="nudge"
        />
      </div>
      <div v-if="ready" class="scale">
        <button aria-label="缩小" :disabled="zoom <= 1" @click="scale(zoom - 0.1)">−</button>
        <input
          type="range"
          aria-label="头像缩放"
          min="1"
          max="5"
          step="0.01"
          :value="zoom"
          @input="scale(($event.target as HTMLInputElement).valueAsNumber)"
        />
        <button aria-label="放大" :disabled="zoom >= 5" @click="scale(zoom + 0.1)">+</button>
        <output>{{ Math.round(zoom * 100) }}%</output>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="!ready">正在读取图片…</p>
      <footer>
        <canvas v-show="ready" ref="preview" width="128" height="128" aria-label="圆形头像预览" />
        <button v-if="ready" class="reset" @click="reset">重置</button>
        <button class="btn btn--ghost" @click="emit('close')">取消</button>
        <button class="btn" :disabled="!ready" @click="confirm">确认</button>
      </footer>
    </dialog>
  </Teleport>
</template>

<style scoped>
dialog {
  width: min(432px, calc(100vw - 24px));
  max-height: calc(100dvh - 24px);
  padding: clamp(14px, 4vw, 24px);
  border: 1px solid var(--ink);
  color: var(--ink);
}
dialog::backdrop {
  background: rgb(12 17 24 / 38%);
}
header,
footer,
.scale {
  display: flex;
  align-items: center;
  gap: 10px;
}
header {
  justify-content: space-between;
  margin-bottom: 18px;
}
h2 {
  margin: 0;
  border-left: 4px solid;
  padding-left: 10px;
  font-size: 20px;
  line-height: 1.1;
}
header button,
.scale button {
  height: 32px;
  width: 32px;
  font-size: 22px;
}
.stage {
  position: relative;
  overflow: hidden;
  background: var(--soft);
  width: min(100%, max(180px, calc(100dvh - 248px)));
  margin: auto;
}
.stage canvas {
  display: block;
  width: 100%;
  cursor: grab;
  touch-action: none;
}
.stage canvas:active {
  cursor: grabbing;
}
.stage::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: 50%;
  box-shadow:
    0 0 0 200vmax rgb(0 0 0 / 54%),
    inset 0 0 0 1px white;
}
.scale {
  margin: 12px 0;
}
input {
  min-width: 0;
  flex: 1;
  accent-color: var(--ink);
  cursor: pointer;
}
output {
  width: 4ch;
  font: 12px var(--font-display);
  text-align: right;
}
button:disabled {
  opacity: 0.35;
  cursor: default;
}
footer {
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
footer canvas {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  outline: 1px solid var(--line);
}
.reset {
  font-size: 12px;
}
.btn--ghost {
  margin-left: auto;
}
[role='alert'] {
  color: var(--accent);
}
@media (max-width: 380px) {
  .btn {
    padding: 0 10px;
  }
  footer {
    gap: 7px;
  }
}
</style>
