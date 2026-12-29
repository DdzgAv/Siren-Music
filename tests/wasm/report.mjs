import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const rows = readFileSync(process.argv[2] ?? new URL('./results.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
assert.equal(rows.length, 18)
for (const row of rows) {
  assert.deepEqual(row.formats, { mp3: 334, flac: 333, wav: 333 })
  assert.equal(row.tracks, 1000)
  assert.equal(row.progress, 1000)
  if (row.variant !== 'skipParse') {
    assert.equal(row.valid, 1000)
    assert.equal(row.covers, 334)
  }
}
function stats(group, fn) {
  const values = group.map(fn).sort((a, b) => a - b)
  return [values[1], values[0], values[2]].map((v) => Number(v.toFixed(3))).join(' / ')
}
console.log('中位数 / 最小 / 最大，时间单位 ms')
for (const name of ['first', 'repeat', 'instrumented', 'memory', 'skipTimer', 'skipParse']) {
  const group = rows.filter((r) => r.variant === name)
  assert.deepEqual(
    group.map((r) => r.round),
    [1, 2, 3],
  )
  console.log(
    name,
    group.map((r) => r.ms),
    stats(group, (r) => r.ms),
    '长任务',
    group.flatMap((r) => r.longTasks),
  )
  if (name === 'first')
    console.log(
      '模块执行',
      stats(group, (r) => r.loadMs),
    )
  if (!group[0].timings.getFile) continue
  console.log(
    '枚举',
    stats(group, (r) => r.enumeration),
  )
  for (const key of Object.keys(group[0].timings))
    console.log(
      key,
      ...['count', 'sum', 'median', 'p95'].map((field) =>
        stats(group, (r) => r.timings[key][field]),
      ),
    )
  if (name !== 'skipParse') {
    const parseSum = (r) => r.timings.mp3.sum + r.timings.wav.sum + r.timings.flac.sum
    console.log(
      '每首平均解析',
      stats(group, (r) => parseSum(r) / 1000),
      '读取占解析累计时长 %',
      stats(group, (r) => (100 * r.timings.blobRead.sum) / parseSum(r)),
    )
  }
}
