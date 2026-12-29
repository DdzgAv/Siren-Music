import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

function load(filename) {
  return readFileSync(filename, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
}
const [fixtures, ...worker] = load(process.argv[2] ?? new URL('./stress.jsonl', import.meta.url))
const [source, ...baseline] = load(
  process.argv[3] ?? new URL('./stress-baseline.jsonl', import.meta.url),
)
assert.deepEqual(fixtures, source)
assert.equal(worker.length, 48)
assert.equal(baseline.length, 20)
const data = [...worker, ...baseline]
function median(values) {
  const a = values.toSorted((a, b) => a - b)
  return (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2
}
const mb = 2 ** 20
const fmt = (n) => (Math.round(n * 100 + 1e-7) / 100).toFixed(2)
const range = (values) =>
  fmt(median(values)) + ' (' + fmt(Math.min(...values)) + '–' + fmt(Math.max(...values)) + ')'
const names = {
  wav: 'WAV',
  flac: 'FLAC',
  vbr: 'VBR',
  cover: '大封面',
  mixed: '混合整读',
  guard: '混合限额',
}
const modes = { A: '原版', C: 'Rust', D: 'TS' }
const mem = [],
  detail = []
console.log('|批次|方案|首次 ms|重扫 ms|进程树峰值 MiB|峰值增量 MiB|')
console.log('|---|---|---:|---:|---:|---:|')
for (const [kind, name] of Object.entries(names)) {
  const filter = (mode) => data.filter((r) => r.mode === mode && r.kind === kind)
  const expected = baseline.find((r) => r.kind === (kind === 'guard' ? 'mixed' : kind)).fields
  for (const mode of kind === 'guard' ? 'CD' : 'ACD') {
    const group = filter(mode)
    assert.deepEqual(
      group.map((r) => r.round),
      [1, 2, 3, 4],
    )
    const actual = structuredClone(group[0].fields)
    for (const [key, fields] of Object.entries(actual)) {
      // 归档的旧实现使用整数 kbps，新版本须与原版精确一致。
      if (
        key.endsWith('.mp3') &&
        mode === 'C' &&
        fields.bitrate === 82000 &&
        !('reserved' in group[0].times[0])
      ) {
        assert.ok(Math.abs(expected[key].bitrate - fields.bitrate) < 650)
        fields.bitrate = expected[key].bitrate
      }
    }
    assert.deepEqual(actual, expected)
    const map = (fn) => group.map(fn)
    for (const r of group) {
      assert.equal(r.memory.phases.length, 4)
      assert.ok(r.memory.processes > 1 && r.memory.samples > 10)
      assert.equal(r.times.length, 4)
      for (const t of r.times) {
        assert.equal(t.fallback, kind === 'guard' ? 8 : 0)
        assert.equal(t.count, { wav: 4, flac: 4, vbr: 12, cover: 12, mixed: 16, guard: 16 }[kind])
      }
    }
    const label = kind === 'mixed' && mode === 'A' ? '混合' : name
    const prefix = '|' + label + '|' + modes[mode] + '|'
    const line = [
      map((r) => r.times[0].total),
      map((r) => median(r.times.slice(1).map((t) => t.total))),
      map((r) => r.memory.peak / mb),
      map((r) => r.memory.delta / mb),
    ]
    console.log(prefix + line.map(range).join('|') + '|')
    const phase = [0, 1, 2, 3].map((i) =>
      median(map((r) => (r.memory.phases[i].peak - r.memory.baseline) / mb)),
    )
    mem.push(
      prefix +
        [
          ...phase,
          median(map((r) => (r.memory.end - r.memory.baseline) / mb)),
          Math.max(...map((r) => r.memory.peak / mb)),
        ]
          .map(fmt)
          .join('|') +
        '|',
    )
    detail.push(
      prefix +
        ['init', 'scan', 'service', 'read', 'bridge']
          .map((key) => fmt(median(map((r) => r.times[0][key]))))
          .join('|') +
        '|',
    )
  }
}
console.log(
  '\n|批次|方案|首次|重扫 1|重扫 2|重扫 3|结束增量|最大绝对峰值|\n|---|---|---:|---:|---:|---:|---:|---:|',
)
console.log(mem.join('\n'))
console.log(
  '\n|批次|方案|初始化|扫描|处理累计|整读累计|往返额外累计|\n|---|---|---:|---:|---:|---:|---:|',
)
console.log(detail.join('\n'))
const times = data.flatMap((r) => r.times)
console.log(
  '\n共',
  times.length,
  '次扫描，长任务数',
  times.flatMap((t) => t.longTasks).length,
  '，物理占用采样点',
  data.reduce((n, r) => n + r.memory.samples, 0),
  '，最大间隔 ms',
  Math.max(...data.map((r) => r.memory.maxGapMs)),
)
const [same, ...sustained] = load(
  process.argv[4] ?? new URL('./stress-sustained.jsonl', import.meta.url),
)
assert.deepEqual(fixtures, same)
assert.equal(sustained.length, 18)
const [original, ...extra] = load(
  process.argv[5] ?? new URL('./stress-original-sustained.jsonl', import.meta.url),
)
assert.deepEqual(original, fixtures)
assert.equal(extra.length, 6)
sustained.push(...extra)
console.log(
  '\n|批次|方案|第 1 次|第 4 次|第 10 次|第 20 次|峰值增量|结束增量|重扫 ms|封面重试失败数|\n|---|---|---:|---:|---:|---:|---:|---:|---:|---:|',
)
for (const kind of ['cover', 'mixed', 'guard']) {
  for (const mode of kind === 'guard' ? 'CD' : 'ACD') {
    const group = sustained.filter((r) => r.kind === kind && r.mode === mode)
    assert.deepEqual(
      group.map((r) => r.round),
      [1, 2, 3],
    )
    const expectedFields = data.find((r) => r.mode === mode && r.kind === kind).fields
    for (const [name, fields] of Object.entries(group[0].fields))
      assert.deepEqual(fields, expectedFields[name])
    const failures = group.flatMap((r) => r.coverIssues).filter((x) => x.failed).length
    for (const r of group) {
      assert.equal(r.memory.phases.length, 20)
      assert.equal(r.times.length, 20)
      for (const t of r.times) {
        assert.equal(t.count, kind === 'cover' ? 12 : 16)
        assert.equal(t.fallback, kind === 'guard' ? 8 : 0)
      }
    }
    const at = (i) => group.map((r) => (r.memory.phases[i].peak - r.memory.baseline) / mb)
    const stats = [
      ...[0, 3, 9, 19].map((i) => fmt(median(at(i)))),
      range(group.map((r) => r.memory.delta / mb)),
      fmt(median(group.map((r) => (r.memory.end - r.memory.baseline) / mb))),
      range(group.map((r) => median(r.times.slice(1).map((t) => t.total)))),
    ]
    console.log(
      '|' +
        [
          mode === 'A' && kind === 'mixed' ? '混合' : names[kind],
          modes[mode],
          ...stats,
          failures,
        ].join('|') +
        '|',
    )
  }
}
const scans = sustained.flatMap((r) => r.times)
console.log(
  '\n连续测试',
  scans.length,
  '次扫描，长任务数',
  scans.flatMap((t) => t.longTasks).length,
  '，物理占用采样点',
  sustained.reduce((n, r) => n + r.memory.samples, 0),
  '，最大间隔 ms',
  Math.max(...sustained.map((r) => r.memory.maxGapMs)),
)
