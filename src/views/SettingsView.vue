<script setup lang="ts">
const sections = [
  {
    title: '扫描',
    rows: [
      { label: '递归扫描子文件夹', value: '开启' },
      { label: '忽略隐藏文件', value: '开启' },
      { label: '支持格式', value: 'WAV / MP3 / FLAC' },
    ],
  },
  {
    title: '播放',
    rows: [
      { label: '默认播放模式', value: '顺序播放' },
      { label: '默认音量', value: '80%' },
      { label: '断点续播', value: '开启' },
    ],
  },
  {
    title: '外观',
    rows: [
      { label: '主题', value: '纯白工业风' },
      { label: '字体', value: '系统字体（可替换）' },
    ],
  },
  {
    title: '关于',
    rows: [
      { label: '版本', value: '0.1.0 · M1' },
      { label: '开源许可', value: 'MIT' },
    ],
  },
]
</script>

<template>
  <section>
    <p class="page-label">SETTINGS</p>
    <h1 class="page-title">设置</h1>
    <p class="page-desc">当前为骨架，选项将在后续里程碑接入。</p>

    <div class="settings">
      <section class="block">
        <h2 class="block-title">K 歌</h2>
        <dl class="rows">
          <div class="row">
            <dt>麦克风</dt>
            <dd>手动开启，退出 K 歌后释放</dd>
          </div>
          <div class="row">
            <dt>录音仅保存在当前浏览器</dt>
            <dd><RouterLink to="/recordings">我的录音 →</RouterLink></dd>
          </div>
        </dl>
      </section>
      <section v-for="section in sections" :key="section.title" class="block">
        <h2 class="block-title">{{ section.title }}</h2>
        <dl class="rows">
          <div v-for="row in section.rows" :key="row.label" class="row">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </div>
        </dl>
      </section>
    </div>
  </section>
</template>

<style scoped>
.settings {
  margin-top: 40px;
  max-width: 720px;
}

.block {
  border-top: 1px solid var(--line);
  padding: 20px 0 8px;
}

.block-title {
  margin: 0 0 12px;
  font-family: var(--font-display);
  font-size: 12px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--steel);
}

.rows {
  margin: 0;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
}

.row dt {
  color: var(--ink);
}

.row dd {
  margin: 0;
  color: var(--muted);
}
.row a {
  color: var(--ink);
}
.row a:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}
</style>
