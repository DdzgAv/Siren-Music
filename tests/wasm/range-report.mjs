import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
console.log(
  '# M13-01 · 按需读取实测明细\n\n[样本、指标和结论](RANGES.md)。耗时单位 ms，内存单位 MiB。括号为轮间范围。取图组的扫描列含校验，额外等待含预算排队。',
)
const names = { A: '原版', C: 'Rust 整读', D: 'TS 整读', E: 'Rust 分段' }
const labels = { wav: 'WAV', flac: 'FLAC', vbr: 'VBR', cover: '大封面', mixed: '混合' }
const rows = (f) =>
  readFileSync(new URL(f + '.jsonl', import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
const prefix = process.argv[2] || 'range'
const [fixture, ...previous] = rows('stress-baseline')
const mb = 2 ** 20
const median = (a) => {
  const b = a.toSorted((x, y) => x - y)
  return (b[Math.floor(b.length / 2)] + b[Math.floor((b.length - 1) / 2)]) / 2
}
const n = (v) => (Math.round(v * 100 + 1e-7) / 100).toFixed(2)
const range = (a) => n(median(a)) + ' (' + n(Math.min(...a)) + '–' + n(Math.max(...a)) + ')'
const line = (...cols) => console.log('|' + cols.join('|') + '|')
function head(...cols) {
  line(...cols)
  line(...cols.map(() => '---'))
}
const phases = {
  long: '完整时长，4 轮，每轮 4 次',
  repeat: '连续压力，3 轮，每轮 20 次',
  verify: '连续取回并校验全部大封面，3 轮，每轮 20 次',
}
for (const [phase, title] of Object.entries(phases)) {
  const [info, ...runs] = rows(prefix + '-' + phase)
  assert.deepEqual(info, fixture)
  const rounds = phase === 'long' ? 4 : 3
  const scans = phase === 'long' ? 4 : 20
  const modes = phase === 'repeat' ? 'CDE' : 'ACDE'
  const kinds =
    phase === 'long' ? Object.keys(labels) : phase === 'repeat' ? ['cover', 'mixed'] : ['cover']
  assert.equal(runs.length, rounds * modes.length * kinds.length)
  console.log('\n## ' + title + '\n')
  head('批次', '方案', '首次 ms', '重扫 ms', '峰值增量 MiB', '绝对峰值 MiB', '结束增量 MiB')
  const parts = []
  for (const kind of kinds) {
    const reference = previous.find((r) => r.kind === kind).fields
    for (const mode of modes) {
      const group = runs.filter((r) => r.kind === kind && r.mode === mode)
      const map = (f) => group.map(f)
      assert.deepEqual(
        map((r) => r.round),
        Array.from({ length: rounds }, (_, i) => i + 1),
      )
      assert.deepEqual(group[0].fields, reference)
      for (const r of group) {
        assert.deepEqual(r.coverIssues, [])
        assert.equal(r.times.length, scans)
        assert.equal(r.memory.phases.length, scans)
        assert.ok(r.memory.processes > 1 && r.memory.samples > 10)
        for (const t of r.times) {
          assert.equal(t.fallback, 0)
          assert.equal(t.count, { wav: 4, flac: 4, cover: 12, vbr: 12, mixed: 16 }[kind])
          if (mode !== 'A') {
            assert.ok(t.reserved <= t.budget && t.reserved > 0)
            assert.equal(t.budget, mode === 'E' ? 2 * mb : 96 * mb)
            assert.ok(t.bytes > 0)
            if (mode === 'E') assert.ok(t.bytes <= t.count * 524288)
          }
          if (phase === 'verify') assert.equal(t.verified, 12)
        }
      }
      const warm = map((r) => median(r.times.slice(1).map((t) => t.total)))
      line(
        labels[kind],
        names[mode],
        range(map((r) => r.times[0].total)),
        range(warm),
        range(map((r) => r.memory.delta / mb)),
        n(median(map((r) => r.memory.peak / mb))),
        n(median(map((r) => (r.memory.end - r.memory.baseline) / mb))),
      )
      const first = (key) => n(median(map((r) => r.times[0][key])))
      parts.push([
        labels[kind],
        names[mode],
        first('init'),
        first('scan'),
        first('service'),
        mode === 'A' ? '—' : first('read'),
        mode === 'A' ? '—' : first('bridge'),
        group[0].times[0].bytes ?? '—',
        mode === 'A'
          ? '—'
          : n(Math.max(...group.flatMap((r) => r.times.map((t) => t.reserved))) / mb),
      ])
    }
  }
  console.log('')
  head(
    '批次',
    '方案',
    '启动',
    '扫描',
    '处理累计',
    '读取累计',
    '额外等待累计',
    '输入字节',
    '最大预留 MiB',
  )
  for (const part of parts) line(...part)
  const times = runs.flatMap((r) => r.times)
  console.log(
    '\n共',
    times.length,
    '次扫描，长任务',
    times.flatMap((t) => t.longTasks).length,
    '次，采样',
    runs.reduce((a, r) => a + r.memory.samples, 0),
    '点，最大采样间隔',
    n(Math.max(...runs.map((r) => r.memory.maxGapMs))),
    'ms。',
  )
}
console.log('\n## 1000 首短样本，4 轮\n')
const short = rows(prefix + '-short')
assert.equal(short.length, 16)
head('方案', '首次 ms', '重扫 ms', '首次输入字节', '与原版不同', '与预期标题不同', '长任务')
for (const mode of 'ACDE') {
  const group = short.filter((r) => r.mode === mode)
  assert.deepEqual(
    group.map((r) => r.round),
    [1, 2, 3, 4],
  )
  const rust = 'CE'.includes(mode)
  for (const r of group) {
    assert.equal(r.cancelled, 0)
    assert.equal(r.corruptFallback, rust ? 1 : 0)
    for (const t of r.pair) {
      assert.equal(t.tracks, 1000)
      assert.equal(t.fallback, 0)
      assert.equal(t.covers, 334)
      if (mode !== 'A') assert.ok(t.reserved <= t.budget)
      assert.equal(t.mismatch, rust ? 167 : 0)
      assert.deepEqual(t.differences, rust ? { title: 167 } : {})
      assert.equal(t.wrongTitle, rust ? 0 : 167)
    }
  }
  const first = group[0].pair[0]
  line(
    names[mode],
    ...[0, 1].map((i) => range(group.map((r) => r.pair[i].total))),
    first.bytes ?? '—',
    first.mismatch,
    first.wrongTitle,
    group.flatMap((r) => r.pair.flatMap((t) => t.longTasks)).length,
  )
}
