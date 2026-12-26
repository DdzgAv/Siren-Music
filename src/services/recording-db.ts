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
}

export interface KaraokeRecording {
  info: RecordingInfo
  audio: Blob
}

const DB_NAME = 'hydrogen-karaoke'
const RECORDINGS = 'recordings'
const AUDIO = 'audio'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('浏览器本地存储不可用'))
      return
    }
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(RECORDINGS, { keyPath: 'id' })
      request.result.createObjectStore(AUDIO)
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

export async function saveRecording({ info, audio }: KaraokeRecording): Promise<void> {
  await transact([RECORDINGS, AUDIO], 'readwrite', (tx) => {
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
  await transact([RECORDINGS, AUDIO], 'readwrite', (tx) => {
    tx.objectStore(AUDIO).delete(id)
    return tx.objectStore(RECORDINGS).delete(id)
  })
}
