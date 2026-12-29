import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Track } from '@/core/source/types'
import { useLibraryStore } from '@/stores/library'
import { useNotice } from '@/composables/useNotice'
import {
  isDirectoryPickerSupported,
  pickAudioFileHandles,
  pickAudioFiles,
  pickMusicDirectory,
} from '@/adapters/fs'
import { scanFiles, scanLocalDirectory, type ScanProgress } from '@/sources/local/scanner'
import { persistLibraryChanges } from '@/services/library-persistence'
import { getRoots } from '@/sources/local/roots'
import { getStandaloneFiles } from '@/sources/local/standalone'
import { getFileHandle } from '@/sources/local/file-index'
import { restoreAccessIndex } from '@/sources/local/restore'
import { fileKey } from '@/sources/local/origins'
import type { PickedFileHandle } from '@/types/fs'
import { extractCoverDataUrl } from '@/services/cover-cache'

export function useLocalImport() {
  const library = useLibraryStore()
  const { notify } = useNotice()
  const supported = isDirectoryPickerSupported()

  const restoring = ref(false)
  const menuOpen = ref(false)
  const scanToastVisible = ref(false)
  const scanned = ref(0)

  function beginScan() {
    scanned.value = 0
    library.beginScan()
  }

  function report(progress: ScanProgress, offset = 0) {
    scanned.value = offset + progress.parsed
    library.updateScan(progress)
  }

  const scanning = computed(() => library.status === 'scanning')
  async function refreshFolders() {
    if (scanning.value || library.needsAccess) return
    const roots = getRoots()
    if (!roots.length) return
    beginScan()
    let failed = 0
    const incoming: Track[] = []
    try {
      for (const root of roots) {
        try {
          const offset = scanned.value
          const tracks = await scanLocalDirectory(root, {
            onProgress: (progress) => report(progress, offset),
          })
          for (const track of tracks) incoming.push(track)
        } catch {
          failed++
        }
      }
      library.addTracks(incoming)
      if (failed < roots.length && !(await persistLibrary())) return
      if (failed) {
        scanToastVisible.value = false
        notify(`有 ${failed} 个文件夹无法读取，请重新导入`)
      }
    } finally {
      library.setStatus('ready')
    }
  }

  async function chooseFolder() {
    menuOpen.value = false
    if (scanning.value) return
    if (!supported) {
      notify('当前浏览器不支持文件夹选择，请使用 Chrome 或 Edge')
      return
    }

    try {
      const handle = await pickMusicDirectory()
      if (!handle) return
      library.addFolder(handle.name)
      beginScan()

      const tracks = await scanLocalDirectory(handle, {
        onProgress: report,
      })

      const total = library.progress.total
      const added = library.addTracks(tracks)
      if (!(await persistLibrary())) return
      const skipped = Math.max(total - tracks.length, 0)
      notify(
        added > 0
          ? `已添加 ${added} 首歌曲${skipped > 0 ? `，跳过 ${skipped} 个文件` : ''}`
          : '没有新的歌曲',
      )
    } catch {
      library.setStatus('idle')
      notify('扫描失败，请重试')
    }
  }

  async function scanAndAdd(files: File[], handles?: PickedFileHandle[]) {
    if (files.length === 0) return

    beginScan()
    try {
      const tracks = await scanFiles(files, report, handles)
      const added = library.addTracks(tracks)
      if (!(await persistLibrary())) return
      notify(added > 0 ? `已添加 ${added} 首歌曲` : '没有新的歌曲')
    } catch {
      library.setStatus('idle')
      notify('解析文件失败，请重试')
    }
  }

  async function chooseFiles() {
    if (scanning.value) return
    menuOpen.value = false

    try {
      const handles = await pickAudioFileHandles()

      // 不支持文件句柄的浏览器回退到 input，刷新后无法恢复授权
      if (handles === null) {
        await scanAndAdd(await pickAudioFiles())
        return
      }
      if (handles.length === 0) return

      const files: File[] = []
      const valid: typeof handles = []
      for (const handle of handles) {
        try {
          files.push(await handle.getFile())
          valid.push(handle)
        } catch {
          // 单个文件读取失败不影响其他文件
        }
      }

      await scanAndAdd(files, valid)
    } catch {
      notify('选择文件失败，请重试')
    }
  }

  function onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null
    if (!target?.closest('.import-wrap')) menuOpen.value = false
  }

  let scanToastTimer: ReturnType<typeof setTimeout> | null = null

  watch(
    scanning,
    (value) => {
      if (scanToastTimer) {
        clearTimeout(scanToastTimer)
        scanToastTimer = null
      }
      if (value) {
        scanToastVisible.value = true
        return
      }
      if (library.status === 'idle') scanToastVisible.value = false
      if (!scanToastVisible.value) return
      scanToastTimer = setTimeout(() => {
        scanToastVisible.value = false
        scanToastTimer = null
      }, 650)
    },
    { immediate: true },
  )

  onMounted(() => document.addEventListener('click', onDocumentClick))
  onBeforeUnmount(() => {
    document.removeEventListener('click', onDocumentClick)
    if (scanToastTimer) clearTimeout(scanToastTimer)
  })

  async function persistLibrary() {
    try {
      await persistLibraryChanges(library.tracks)
      return true
    } catch {
      notify('曲库保存失败，本次更改可能在刷新后丢失，请检查浏览器存储空间')
      return false
    }
  }

  async function recoverMissingCovers() {
    const missing = library.tracks.filter((track) => !track.coverUrl)
    if (missing.length === 0) return

    const covers = new Map<string, string>()
    let cursor = 0

    const worker = async () => {
      while (cursor < missing.length) {
        const track = missing[cursor]
        cursor += 1
        const handle = getFileHandle(fileKey(track))
        if (!handle) continue
        try {
          const dataUrl = await extractCoverDataUrl(await handle.getFile())
          if (dataUrl) covers.set(track.id, dataUrl)
        } catch {
          // 单个封面失败不影响恢复
        }
      }
    }

    await Promise.all(Array.from({ length: 4 }, worker))
    if (covers.size > 0) {
      library.applyCovers(covers)
      return persistLibrary()
    }
  }

  async function restoreAccess() {
    if (restoring.value) return
    const roots = getRoots()
    const files = getStandaloneFiles()
    if (roots.length === 0 && files.length === 0) {
      notify('没有可恢复的文件，请重新导入')
      return
    }

    restoring.value = true
    try {
      const { granted, denied, restored, ambiguous } = await restoreAccessIndex(
        roots,
        files,
        library.tracks,
      )
      const missing = library.tracks.filter((track) => !getFileHandle(fileKey(track))).length
      library.setNeedsAccess(missing > 0 || denied > 0)
      if ((await recoverMissingCovers()) === false) return
      if (ambiguous) notify('旧曲库有重名或无法确认来源的文件，请授权所有目录或重新导入')
      else if (denied || missing)
        notify(`已恢复 ${restored} 个文件，${denied} 个来源不可用，${missing} 首待恢复`)
      else notify(`已恢复 ${granted} 个文件夹、${restored} 个文件`)
    } catch {
      notify('恢复访问失败，请重新导入')
    } finally {
      restoring.value = false
    }
  }

  function deleteLocalTrack(id: string) {
    const track = library.tracks.find((item) => item.id === id)
    if (!track) return
    library.removeTrack(track.id)
    void persistLibrary()
    notify(`已从曲库移除「${track.title}」`)
  }

  return {
    restoring,
    menuOpen,
    scanning,
    scanToastVisible,
    scanned,
    chooseFolder,
    chooseFiles,
    refreshFolders,
    restoreAccess,
    deleteLocalTrack,
  }
}
