<script setup lang="ts">
import { ref, watch } from 'vue'
import { selected, useSources, online } from '@/composables/useSources'
import { runScript, type ScriptSource } from '@/adapters/lx'
import { loggedIn, loginOpen } from '@/composables/useKugouAccount'

const { scripts, install, error, select, update } = useSources()
const selectAfterLogin = ref(false)
watch(loggedIn, (ready) => {
  if (ready && selectAfterLogin.value) {
    select('kugou')
    selectAfterLogin.value = false
  }
})
watch(loginOpen, (open) => {
  if (!open) selectAfterLogin.value = false
})
function signIn() {
  selectAfterLogin.value = true
  loginOpen.value = true
}
const field = ref<HTMLInputElement>()
const busy = ref(false)
const status = ref('')
async function importFile() {
  const input = field.value
  const file = input?.files?.[0]
  if (!input || !file || busy.value) return
  input.value = ''
  if (
    !window.confirm(
      '仅导入你信任的 LX 脚本。脚本将保存在当前浏览器，解析时可读取所选歌曲信息。访问外部服务前将单独询问。',
    )
  )
    return
  busy.value = true
  status.value = '正在检查脚本…'
  try {
    await install(file)
    status.value = error.value ? '' : '导入成功，选择「使用」即可切换'
  } finally {
    busy.value = false
  }
}
async function test(s: ScriptSource) {
  busy.value = true
  error.value = ''
  status.value = '正在测试初始化…'
  try {
    await runScript(s)
    status.value = s.name + ' 初始化成功，未测试歌曲播放'
  } catch (e) {
    status.value = ''
    error.value = e instanceof Error ? e.message : '检查失败'
  } finally {
    busy.value = false
  }
}
function toggle(id: string) {
  update(id)
  status.value = ''
}
function remove(s: ScriptSource) {
  if (window.confirm('移除「' + s.name + '」？队列中使用此源的曲目将无法再次解析。')) {
    update(s.id, true)
    status.value = ''
  }
}
</script>
<template>
  <div class="heading">
    <h2>音源管理</h2>
    <button v-if="online" class="btn" :disabled="busy" @click="field?.click()">
      ＋ 导入 LX 脚本
    </button>
  </div>
  <input
    ref="field"
    type="file"
    hidden
    accept=".js"
    aria-label="选择 LX 音源文件"
    @change="importFile"
  />
  <template v-if="online">
    <div class="row">
      <strong>酷狗音乐</strong>
      <button v-if="!loggedIn" class="choice" @click="signIn">扫码登录</button>
      <button v-else class="choice" :aria-pressed="selected === 'kugou'" @click="select('kugou')">
        {{ selected === 'kugou' ? '✓ 当前音源' : '使用' }}
      </button>
    </div>
    <h3 v-if="scripts.length">
      自定义音源 <small>{{ scripts.length }}</small>
    </h3>
    <div v-for="s in scripts" :key="s.id" class="row">
      <div>
        <strong>{{ s.name }}</strong
        ><small>版本 {{ s.version }} · {{ s.enabled ? '已启用' : '已停用' }}</small>
      </div>
      <div class="actions">
        <button
          v-if="s.enabled"
          class="choice"
          :aria-pressed="selected === s.id"
          @click="select(s.id)"
        >
          {{ selected === s.id ? '✓ 当前音源' : '使用' }}
        </button>
        <button :disabled="busy" @click="test(s)">检查脚本</button>
        <button :disabled="busy" @click="toggle(s.id)">
          {{ s.enabled ? '停用' : '启用' }}
        </button>
        <button :disabled="busy" @click="remove(s)">移除</button>
      </div>
    </div>
  </template>
  <p v-else>在线音源已停用</p>
  <p v-if="error" role="alert">{{ error }}</p>
  <p v-else-if="status" role="status">{{ status }}</p>
</template>
