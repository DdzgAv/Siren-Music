<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; success: [] }>()

const image = ref('')
const key = ref('')
const message = ref('')
const error = ref('')
const loading = ref(false)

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

async function start() {
  reset()
  loading.value = true
  try {
    const response = await fetch('/api/login/qr')
    const data = (await response.json()) as { key?: string; image?: string; message?: string }
    if (!response.ok || !data.key) throw new Error(data.message || '二维码生成失败')

    key.value = data.key
    image.value = data.image || ''
    message.value = '请用酷狗 App 扫码登录'
    timer = setInterval(poll, 1500)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '登录服务不可用'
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
          <div class="qr">
            <img v-if="image" :src="image" alt="酷狗登录二维码" />
            <span v-else-if="loading">生成中…</span>
            <span v-else>二维码不可用</span>
          </div>
          <p class="message">{{ error || message || '准备中…' }}</p>
          <p class="tip">登录态只保存在本地 BFF，前端拿不到原始 cookie。</p>
        </div>
      </section>
    </div>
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
  display: grid;
  place-items: center;
  width: 220px;
  height: 220px;
  border: 1px solid var(--line);
  background: var(--soft);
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

.message {
  margin: 16px 0 4px;
  font-size: 13px;
}

.tip {
  margin: 0;
  color: var(--muted);
  font-size: 11px;
}
</style>
