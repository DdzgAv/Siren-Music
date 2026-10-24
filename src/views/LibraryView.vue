<script setup lang="ts">
import { useLibraryStore } from '@/stores/library'
import { isDirectoryPickerSupported, pickMusicDirectory } from '@/adapters/fs'
import { useNotice } from '@/composables/useNotice'

const library = useLibraryStore()
const { notify } = useNotice()
const supported = isDirectoryPickerSupported()

async function chooseFolder() {
  if (!supported) {
    notify('当前浏览器不支持文件夹选择，请使用 Chrome 或 Edge')
    return
  }

  try {
    const handle = await pickMusicDirectory()
    if (!handle) return
    library.addFolder(handle.name)
    notify(`已选择「${handle.name}」，扫描将在 M2 接入`)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    notify('选择文件夹失败，请重试')
  }
}
</script>

<template>
  <section>
    <header class="head">
      <div>
        <p class="page-label">LIBRARY / 本地曲库</p>
        <h1 class="page-title">全部歌曲</h1>
        <p class="page-desc">本地音乐优先。文件只在本机读取，不上传。</p>
      </div>
      <button class="btn" type="button" @click="chooseFolder">导入文件夹</button>
    </header>

    <div class="stats">
      <div>
        <div class="stat-value">{{ library.trackCount }}</div>
        <div class="stat-label">Songs</div>
      </div>
      <div>
        <div class="stat-value">{{ library.albumCount }}</div>
        <div class="stat-label">Albums</div>
      </div>
      <div>
        <div class="stat-value">{{ library.artistCount }}</div>
        <div class="stat-label">Artists</div>
      </div>
    </div>

    <div class="list-head" aria-hidden="true">
      <span>#</span>
      <span>标题</span>
      <span>艺术家</span>
      <span>专辑</span>
      <span>时长</span>
    </div>

    <div class="panel">
      <p class="panel-title">还没有音乐</p>
      <p class="panel-text">
        选择一个文件夹，把里面的 WAV / MP3 / FLAC 加入曲库。曲库索引保存在本机，刷新后重新授权即可恢复。
      </p>
      <button class="btn" type="button" @click="chooseFolder">选择音乐文件夹</button>
      <p class="hint">支持 Chrome / Edge · 不上传文件 · 当前为 M1 骨架</p>
    </div>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
}

.list-head {
  display: grid;
  grid-template-columns: 40px minmax(0, 2.2fr) minmax(0, 1.2fr) minmax(0, 1.2fr) 60px;
  gap: 16px;
  padding: 0 12px 8px;
  border-bottom: 1px solid var(--line);
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--muted);
  text-transform: uppercase;
}

.list-head span:last-child {
  text-align: right;
}

@media (max-width: 900px) {
  .head {
    align-items: flex-start;
    flex-direction: column;
  }

  .list-head {
    grid-template-columns: 32px minmax(0, 2fr) minmax(0, 1.4fr) 50px;
  }

  .list-head span:nth-child(4) {
    display: none;
  }
}
</style>
