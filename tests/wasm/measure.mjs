import { scanLocalDirectory } from '../../src/sources/local/scanner.ts'
import { parseTrackMetadata } from '../../src/services/metadata.ts'
const now = () => performance.now()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let samples, mode, first
async function timed(key, fn) {
  const start = now()
  if (!first) first = start
  const result = await fn()
  samples[key].push(now() - start)
  return result
}
globalThis.probe = {
  read: (handle) => timed('getFile', () => handle.getFile()),
  parse: (file) =>
    timed(file.name.split('.').pop(), () =>
      mode === 'skipParse'
        ? { duration: 0 }
        : parseTrackMetadata(
            mode === 'memory' ? globalThis.memoryFiles[parseInt(file.name)] : file,
          ),
    ),
  yieldTask: () => timed('yield', () => (mode === 'skipTimer' ? Promise.resolve() : sleep(0))),
}
globalThis.measure = async (variant) => {
  mode = variant
  first = 0
  samples = { getFile: [], mp3: [], flac: [], wav: [], yield: [] }
  const original = Blob.prototype.arrayBuffer
  if (variant !== 'first' && variant !== 'repeat') {
    samples.blobRead = []
    Blob.prototype.arrayBuffer = function () {
      return timed('blobRead', () => original.call(this))
    }
  }
  let progress = 0
  const tasks = []
  const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()))
  if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) throw Error('无法采集长任务')
  observer.observe({ type: 'longtask' })
  await sleep(60)
  const start = now()
  const tracks = await scanLocalDirectory(globalThis.fixture, {
    onProgress: (p) => {
      progress = p.parsed
    },
  })
  const end = now()
  if (samples.blobRead) Blob.prototype.arrayBuffer = original
  await sleep(80)
  tasks.push(...observer.takeRecords())
  observer.disconnect()
  const blocking = tasks
    .filter((t) => t.startTime < end && t.startTime + t.duration > start)
    .map((t) => t.duration)
  const summary = {
    variant,
    ms: end - start,
    enumeration: first ? first - start : null,
    longTasks: blocking,
    progress,
    tracks: tracks.length,
    covers: 0,
    valid: 0,
    formats: {},
    timings: {},
  }
  for (const track of tracks) {
    summary.formats[track.format] = (summary.formats[track.format] ?? 0) + 1
    if (track.coverUrl) {
      summary.covers++
      URL.revokeObjectURL(track.coverUrl)
    }
    if (Math.abs(track.duration - 2) < 0.15 && track.meta.sampleRate === 44100) summary.valid++
  }
  if (
    progress !== 1000 ||
    tracks.length !== 1000 ||
    new Set(tracks.map((t) => t.id)).size !== 1000 ||
    (mode !== 'skipParse' && (summary.valid !== 1000 || summary.covers !== 334))
  )
    throw Error(JSON.stringify(summary))
  for (const [name, values] of Object.entries(samples)) {
    if (!values.length) continue
    values.sort((a, b) => a - b)
    summary.timings[name] = {
      count: values.length,
      sum: values.reduce((a, b) => a + b, 0),
      median: values[Math.floor(values.length / 2)],
      p95: values[Math.ceil(values.length * 0.95) - 1],
    }
  }
  summary.order = tracks.map((t) => parseInt(t.nativeId.split('/').pop()))
  return summary
}
