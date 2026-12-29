import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const runs = readFileSync(process.argv[2] ?? new URL('./comparison.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
assert.equal(runs.length, 16)
function stats(values) {
  const sorted = values.toSorted((a, b) => a - b)
  const median = (sorted[1] + sorted[2]) / 2
  return [median, sorted[0], sorted[3]].map((v) => +v.toFixed(4))
}
for (const mode of 'ABCD') {
  const group = runs.filter((r) => r.mode === mode)
  assert.deepEqual(
    group.map((r) => r.round),
    [1, 2, 3, 4],
  )
  for (const r of group) {
    assert.equal(r.cancelled, 0)
    assert.equal(r.corruptFallback, mode === 'C' ? 1 : 0)
    assert.equal(r.pair.length, 2)
    for (const [index, s] of r.pair.entries()) {
      assert.equal(s.mode, mode)
      assert.equal(s.cold, index === 0)
      assert.equal(s.tracks, 1000)
      assert.equal(s.covers, 334)
      assert.equal(s.fallback, 0)
      assert.deepEqual(s.differences, mode === 'C' ? { title: 167 } : {})
      assert.equal(s.mismatch, mode === 'C' ? 167 : 0)
      assert.equal(s.wrongTitle, mode === 'C' ? 0 : 167)
    }
  }
}
for (const cold of [true, false]) {
  const totals = {}
  for (const mode of 'ABCD') {
    const group = runs.filter((r) => r.mode === mode).map((r) => r.pair[cold ? 0 : 1])
    const values = group.map((s) => s.total)
    const result = {}
    for (const key of ['total', 'init', 'scan', 'service', 'read', 'bridge', 'wasmBytes']) {
      result[key] = stats(group.map((s) => s[key]))
    }
    result.compute = stats(group.map((s) => s.service - s.read))
    console.log(
      mode,
      cold ? '首次' : '重扫',
      values,
      '中位数/最小/最大',
      JSON.stringify(result),
      '长任务',
      group.flatMap((s) => s.longTasks),
    )
    totals[mode] = result.total[0]
  }
  for (const [a, b] of ['AB', 'AC', 'BC', 'BD', 'DC']) {
    console.log(
      a + ' → ' + b,
      (100 * (1 - totals[b] / totals[a])).toFixed(2) + '%',
      (totals[a] / totals[b]).toFixed(2) + 'x',
    )
  }
}
