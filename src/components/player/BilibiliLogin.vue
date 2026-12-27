<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { bilibiliAccount } from '@/adapters/video/bilibili'

const emit = defineEmits<{ change: [] }>()
const loggedIn = ref(false)
const unavailable = ref(false)
const remember = ref(true)
const panel = ref<HTMLDialogElement>()
const image = ref('')
const status = ref('')
const failed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let controller = new AbortController()

function close() {
  clearTimeout(timer)
  controller.abort()
  panel.value?.close()
  image.value = ''
  failed.value = false
}

onBeforeUnmount(close)
onMounted(refreshSession)

async function refreshSession() {
  const signal = controller.signal
  const session = await bilibiliAccount('session', signal).catch(() => null)
  if (!signal.aborted) {
    unavailable.value = typeof session?.loggedIn !== 'boolean'
    loggedIn.value = !!session?.loggedIn
  }
}

async function begin() {
  if (unavailable.value) return refreshSession()
  if (!failed.value) remember.value = true
  close()
  controller = new AbortController()
  const signal = controller.signal
  panel.value?.showModal()
  status.value = loggedIn.value ? '退出中…' : '生成二维码…'
  try {
    if (loggedIn.value) {
      await bilibiliAccount('logout', signal)
      if (signal.aborted) return
      loggedIn.value = false
      close()
      emit('change')
      return
    }
    const data = await bilibiliAccount('qr', signal)
    if (signal.aborted) return
    if (data.loggedIn) {
      loggedIn.value = true
      close()
      emit('change')
      return
    }
    if (!data.image) throw new Error('二维码不可用')
    image.value = data.image
    status.value = '使用哔哩哔哩 App 扫码'
    timer = setTimeout(() => poll(signal), 2000)
  } catch (cause) {
    if (!signal.aborted) fail(cause)
  }
}

function fail(cause: unknown) {
  failed.value = true
  image.value = ''
  status.value =
    cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'B 站登录服务不可用'
}

async function poll(signal: AbortSignal) {
  try {
    const { status: state } = await bilibiliAccount('poll', signal, remember.value)
    if (signal.aborted) return
    if (state === 'confirmed') {
      loggedIn.value = true
      close()
      emit('change')
      return
    }
    if (!state || state === 'expired') throw new Error('二维码已过期')
    if (state === 'scanned') status.value = '已扫码，请在手机上确认'
    timer = setTimeout(() => poll(signal), 2000)
  } catch (cause) {
    if (!signal.aborted) fail(cause)
  }
}
</script>

<template>
  <div class="account">
    <div class="identity">
      <svg
        viewBox="0 0 32 30"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        aria-hidden="true"
      >
        <path d="m7 1 6 6m12-6-6 6" />
        <rect x="2" y="7" width="28" height="21" rx="4" />
        <path d="M10 14v7m12-7v7" />
      </svg>
      <div>
        <small>BILIBILI ACCOUNT</small>
        <b>{{ unavailable ? '连接失败' : loggedIn ? '已登录' : '未登录' }}</b>
      </div>
    </div>
    <button
      type="button"
      class="login"
      :aria-label="unavailable ? '重试连接' : loggedIn ? '退出 B 站' : 'B 站登录'"
      @click="begin"
    >
      {{ unavailable ? '重试' : loggedIn ? '退出登录' : '扫码登录' }}
    </button>
    <dialog
      ref="panel"
      class="qr-panel"
      aria-label="B 站登录"
      @cancel.prevent="close"
      @keydown.esc.stop
    >
      <img v-if="image" :src="image" alt="B 站登录二维码" />
      <strong role="status">{{ status }}</strong>
      <label v-if="image" class="remember">
        <input v-model="remember" type="checkbox" />
        保持登录
      </label>
      <div>
        <button v-if="failed" type="button" @click="begin">重试</button>
        <button type="button" autofocus @click="close">取消</button>
      </div>
    </dialog>
  </div>
</template>

<style scoped>
.account {
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--side);
  gap: var(--gap);
}
.identity {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  background: var(--bg);
}
.identity svg {
  width: 30px;
}
.identity small,
.identity b {
  display: block;
  line-height: 1.35;
}
.identity small {
  font: 600 10px/1.4 var(--font-display);
  color: var(--steel);
  letter-spacing: 0.08em;
}
button {
  background: var(--bg);
  font-size: 13px;
  font-weight: 600;
}
button:hover {
  background: var(--ink);
  color: var(--bg);
}
.qr-panel {
  text-align: center;
  border: 1px solid;
  width: min(286px, 90vw);
  color: var(--ink);
  padding: 22px 12px;
}
.qr-panel::backdrop {
  background: rgb(20 23 28 / 22%);
  backdrop-filter: blur(6px);
}
.qr-panel img {
  width: min(210px, 100%);
  aspect-ratio: 1;
}
.qr-panel strong {
  display: block;
  margin: 8px 0 20px;
}
.remember {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: -8px 0 18px;
  font-size: 13px;
  cursor: pointer;
}
.remember input {
  margin: 0;
  accent-color: var(--ink);
}
.qr-panel button {
  min-width: 86px;
  margin: 0 4px;
  padding: 8px;
  border: 1px solid var(--line);
}
</style>
