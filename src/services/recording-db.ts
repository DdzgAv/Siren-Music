import type { RecordingStems } from '@/adapters/audio/mix-types'

export interface RecordingInfo {
  id: string
  trackId: string
  sourceId: string
  title: string
  artist: string
  createdAt: number
  duration: number
  mimeType: string
  size: number
  mode: 'mix' | 'voice'
  editable?: boolean
}

export interface KaraokeRecording {
  info: RecordingInfo
  audio: Blob
  stems?: RecordingStems
}

const DB_NAME = 'hydrogen-karaoke'
const RECORDINGS = 'recordings'
const AUDIO = 'audio'
const STEMS = 'stems'
const BACKINGS = 'backings'
const BACKING_INDEX = 'backingIndex'

export interface BackingInfo {
  key: string
  title: string
  artist: string
  createdAt: number
  size: number
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('浏览器本地存储不可用'))
      return
    }
    const request = indexedDB.open(DB_NAME, 2)
    request.onupgradeneeded = (event) => {
      if (event.oldVersion < 1) {
        request.result.createObjectStore(RECORDINGS, { keyPath: 'id' })
        request.result.createObjectStore(AUDIO)
      }
      request.result.createObjectStore(STEMS)
      request.result.createObjectStore(BACKINGS)
      request.result.createObjectStore(BACKING_INDEX, { keyPath: 'key' })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

async function transact<T>(
  stores: string[],
  mode: IDBTransactionMode,
  operation: (tx: IDBTransaction) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode)
      tx.onabort = () => reject(tx.error ?? new Error('本地存储操作已取消'))
      const request = operation(tx)
      tx.oncomplete = () => resolve(request.result)
    })
  } finally {
    db.close()
  }
}

export async function saveRecording({ info, audio, stems }: KaraokeRecording): Promise<void> {
  await transact([RECORDINGS, AUDIO, STEMS], 'readwrite', (tx) => {
    if (stems) tx.objectStore(STEMS).put(stems, info.id)
    tx.objectStore(AUDIO).put(audio, info.id)
    return tx.objectStore(RECORDINGS).put(info)
  })
}

export async function listRecordings(): Promise<RecordingInfo[]> {
  const items: RecordingInfo[] = await transact([RECORDINGS], 'readonly', (tx) =>
    tx.objectStore(RECORDINGS).getAll(),
  )
  return items.sort((a, b) => b.createdAt - a.createdAt)
}

export async function loadRecordingAudio(id: string): Promise<Blob | undefined> {
  return transact([AUDIO], 'readonly', (tx) => tx.objectStore(AUDIO).get(id))
}

export async function deleteRecording(id: string): Promise<void> {
  await transact([RECORDINGS, AUDIO, STEMS], 'readwrite', (tx) => {
    tx.objectStore(STEMS).delete(id)
    tx.objectStore(AUDIO).delete(id)
    return tx.objectStore(RECORDINGS).delete(id)
  })
}

export function loadStems(id: string): Promise<RecordingStems | undefined> {
  return transact([STEMS], 'readonly', (tx) => tx.objectStore(STEMS).get(id))
}

export function loadBacking(key: string): Promise<Blob | undefined> {
  return transact([BACKINGS], 'readonly', (tx) => tx.objectStore(BACKINGS).get(key))
}

export async function saveBacking(info: BackingInfo, audio: Blob) {
  await transact([BACKINGS, BACKING_INDEX], 'readwrite', (tx) => {
    tx.objectStore(BACKING_INDEX).put(info)
    return tx.objectStore(BACKINGS).put(audio, info.key)
  })
}

export async function listBackings(): Promise<BackingInfo[]> {
  const items: BackingInfo[] = await transact([BACKING_INDEX], 'readonly', (tx) =>
    tx.objectStore(BACKING_INDEX).getAll(),
  )
  return items.sort((a, b) => b.createdAt - a.createdAt)
}

export async function removeBacking(key: string) {
  await transact([BACKINGS, BACKING_INDEX], 'readwrite', (tx) => {
    tx.objectStore(BACKING_INDEX).delete(key)
    return tx.objectStore(BACKINGS).delete(key)
  })
}
