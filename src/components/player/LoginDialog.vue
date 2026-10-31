<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; success: [] }>()

const image = ref('')
const key = ref('')
const message = ref('')
const error = ref('')
const loading = ref(false)
const scanned = ref(false)

let timer: ReturnType<typeof setInterval> | null = null

function stopPolling() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

function reset() {
  stopPolling()
  image.value = ''
  key.value = ''
  message.value = ''
  error.value = ''
  scanned.value = false
}

async function poll() {
  if (!key.value) return
  try {
    const response = await fetch(`/api/login/qr/status?key=${encodeURIComponent(key.value)}`)
    const data = (await response.json()) as {
      status?: number
      message?: string
      loggedIn?: boolean
    }
    const status = Number(data.status ?? 1)

    if (status === 4 || data.loggedIn) {
      stopPolling()
      message.value = '登录成功'
      emit('success')
      window.setTimeout(() => emit('close'), 600)
      return
    }
    if (status === 2) {
      scanned.value = true
      message.value = '已扫码，请在手机上确认'
      return
    }
    if (status === 0) {
      message.value = '二维码已过期，正在刷新…'
      void start()
    }
  } catch {
    // 网络抖动，下一轮继续
  }
}

const SERVICE_HINT = '登录服务未启动：请先运行 pnpm server，并确认 KuGouMusicApi 在 3000 端口。'

async function start() {
  reset()
  loading.value = true
  try {
    const response = await fetch('/api/login/qr')
    const text = await response.text()
    let data: { key?: string; image?: string; message?: string } = {}

    if (text) {
      try {
        data = JSON.parse(text) as typeof data
      } catch {
        throw new Error(SERVICE_HINT)
      }
    }

    if (!response.ok) throw new Error(data.message || SERVICE_HINT)
    if (!data.key) throw new Error(data.message || '二维码生成失败')

    key.value = data.key
    image.value = data.image || ''
    message.value = '请用酷狗 App 扫码登录'
    timer = setInterval(poll, 1500)
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : ''
    error.value = /json|unexpected end/i.test(detail) || !detail ? SERVICE_HINT : detail
  } finally {
    loading.value = false
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) void start()
    else reset()
  },
)

onBeforeUnmount(stopPolling)
</script>

<template>
  <Teleport to="body">
    <Transition name="dialog">
      <div v-if="open" class="overlay" @click.self="emit('close')">
        <section class="dialog" role="dialog" aria-modal="true">
        <header class="head">
          <div>
            <p class="label">KUGOU LOGIN</p>
            <h2 class="title">扫码登录</h2>
          </div>
          <button class="close" type="button" aria-label="关闭" @click="emit('close')">×</button>
        </header>

          <div class="body">
            <Transition name="qr-swap" mode="out-in">
              <div v-if="image && !scanned" key="qr" class="qr">
                <img :src="image" alt="酷狗登录二维码" />
                <span class="qr-scan" aria-hidden="true"></span>
              </div>
              <div v-else-if="scanned" key="loading" class="qr qr--loading">
                <span class="load-bars" aria-hidden="true"><i></i><i></i><i></i></span>
              </div>
              <div v-else key="empty" class="qr">
                <span>{{ loading ? '生成中…' : '二维码不可用' }}</span>
              </div>
            </Transition>
            <p class="message">{{ error || message || '准备中…' }}</p>
            <button v-if="error" class="retry" type="button" @click="start">重试</button>
            <p class="tip">登录态只保存在本地 BFF，前端拿不到原始 cookie。</p>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgb(17 24 39 / 35%);
}

.dialog {
  width: min(420px, 100%);
  border: 1px solid var(--line);
  background: var(--bg);
  box-shadow: 0 24px 64px rgb(17 24 39 / 18%);
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px 20px 0;
}

.label {
  margin: 0;
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.18em;
  color: var(--muted);
}

.title {
  margin: 4px 0 0;
  font-size: 18px;
}

.close {
  width: 28px;
  height: 28px;
  color: var(--muted);
  font-size: 18px;
  line-height: 1;
}

.body {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 18px 24px 28px;
}

.qr {
  position: relative;
  display: grid;
  place-items: center;
  width: 220px;
  height: 220px;
  border: 1px solid var(--line);
  background: var(--soft);
  overflow: hidden;
}

.qr img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.qr span {
  color: var(--muted);
  font-size: 12px;
}

.qr-scan {
  position: absolute;
  top: -30%;
  left: -20%;
  width: 140%;
  height: 22%;
  background: linear-gradient(180deg, transparent, rgb(255 255 255 / 92%), transparent);
  pointer-events: none;
  animation: qr-scan 2.4s ease-in-out infinite;
}

.qr--loading {
  border-color: var(--ink);
  background: var(--ink);
}

.load-bars {
  display: flex;
  align-items: flex-end;
  gap: 7px;
  height: 68px;
  transform: skewX(-28deg);
}

.load-bars i {
  display: block;
  width: 8px;
  height: 42px;
  background: #fff;
  animation: load-bar 0.9s ease-in-out infinite alternate;
}

.load-bars i:nth-child(2) {
  height: 56px;
  animation-delay: 0.15s;
}

.load-bars i:nth-child(3) {
  height: 34px;
  animation-delay: 0.3s;
}

.dialog-enter-active,
.dialog-leave-active {
  transition: opacity 0.22s ease;
}

.dialog-enter-from,
.dialog-leave-to {
  opacity: 0;
}

.dialog-enter-active .dialog {
  animation: dialog-in 0.3s cubic-bezier(0.22, 0.61, 0.36, 1);
}

.dialog-leave-active .dialog {
  animation: dialog-out 0.2s ease forwards;
}

.qr-swap-enter-active,
.qr-swap-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.26s cubic-bezier(0.22, 0.61, 0.36, 1),
    filter 0.26s ease;
}

.qr-swap-enter-from {
  opacity: 0;
  filter: blur(6px);
  transform: scale(0.92);
}

.qr-swap-leave-to {
  opacity: 0;
  filter: blur(6px);
  transform: scale(1.05);
}

@keyframes qr-scan {
  0% {
    transform: translateY(-80%);
  }

  55%,
  100% {
    transform: translateY(680%);
  }
}

@keyframes load-bar {
  from {
    opacity: 0.35;
    transform: translateY(8px);
  }

  to {
    opacity: 1;
    transform: translateY(-4px);
  }
}

@keyframes dialog-in {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.94);
  }

  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes dialog-out {
  to {
    opacity: 0;
    transform: translateY(8px) scale(0.97);
  }
}

.message {
  margin: 16px 0 4px;
  font-size: 13px;
}

.retry {
  margin: 4px 0 0;
  padding: 2px 0;
  border-bottom: 1px solid var(--ink);
  color: var(--ink);
  font-size: 11px;
}

.tip {
  margin: 0;
  color: var(--muted);
  font-size: 11px;
}
</style>
