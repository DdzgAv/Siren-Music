import type { Track } from '@/core/source/types'
import type { PickedDirectoryHandle, PickedFileHandle } from '@/types/fs'

export interface LibrarySnapshot {
  tracks: Track[]
  roots: PickedDirectoryHandle[]
  /** 单文件导入的句柄（没有目录句柄时也能恢复） */
  files?: PickedFileHandle[]
  rootKeys?: string[]
  fileKeys?: string[]
  savedAt: number
}

const DB_NAME = 'wmp-db'
const STORE = 'state'
const KEY = 'library'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB 不可用'))
      return
    }
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveLibrarySnapshot(snapshot: LibrarySnapshot): Promise<void> {
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('曲库保存已中止'))
      tx.objectStore(STORE).put(snapshot, KEY)
    })
  } finally {
    db.close()
  }
}

export async function loadLibrarySnapshot(): Promise<LibrarySnapshot | undefined> {
  const db = await openDb()
  const snapshot = await new Promise<LibrarySnapshot | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const request = tx.objectStore(STORE).get(KEY)
    request.onsuccess = () => resolve(request.result as LibrarySnapshot | undefined)
    request.onerror = () => reject(request.error)
  })
  db.close()
  return snapshot
}

export async function clearLibrarySnapshot(): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(KEY)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}
