import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const rows = (f) =>
  readFileSync(new URL(f + '.jsonl', import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
const name = process.argv[2] || 'product'
const runs = rows(name)
const fallback = rows(name + '-fallback')
assert.equal(runs.length, 24)
assert.deepEqual(
  fallback.map((r) => r.mode),
  ['off', 'denied', 'missing', 'worker-fail', 'on'],
)
for (const r of [...runs, ...fallback]) {
  const enabled = r.mode === 'on'
  assert.equal(r.wasm, ['off', 'denied'].includes(r.mode) ? 0 : 2)
  assert.equal(r.titles, enabled && r.kind === 'short' ? 167 : 0)
  assert.equal(r.covers, r.count === 1000 ? 334 : r.count === 12 ? 12 : 4)
  assert.ok(r.memory.peak >= r.memory.baseline && r.memory.samples > 0)
  for (const phase of [r.first, r.refreshed]) {
    assert.equal(phase.writes, 1)
    assert.equal(phase.closed, phase.created)
    assert.equal(phase.created, enabled ? 4 : 0)
    assert.equal(phase.parsed, enabled ? Math.min(r.count, r.count === 17 ? 16 : r.count) : 0)
    assert.equal(phase.unsupported, Number(enabled && r.count === 17))
  }
}
const fmt = (n) => (Math.round(n * 100) / 100).toFixed(2)
function range(v) {
  const a = v.toSorted((a, b) => a - b)
  return fmt((a[1] + a[2]) / 2) + ' (' + fmt(a[0]) + '–' + fmt(a[3]) + ')'
}
const line = (...cols) => console.log('|' + cols.join('|') + '|')
function table(...cols) {
  line(...cols)
  line(...cols.map(() => '---'))
}
const labels = { short: '1000 首', mixed: '16 首混合', cover: '12 首大封面' }
console.log(
  '# M13-01 · 生产构建实测明细\n\n[口径与试验结论](PRODUCT.md)。4 轮中位数（最小–最大），时间单位 ms。\n',
)
const more = [],
  memory = [],
  gaps = []
table('批次', '开关', '首次扫描', '导入到列表', '首次保存', '重载到列表', '滚动 fps')
for (const [kind, label] of Object.entries(labels)) {
  for (const mode of ['off', 'on']) {
    const group = runs.filter((r) => r.kind === kind && r.mode === mode)
    assert.deepEqual(
      group.map((r) => r.round),
      [1, 2, 3, 4],
    )
    const prefix = [label, mode === 'on' ? '开' : '关']
    const values = (fn) => range(group.map(fn))
    line(
      ...prefix,
      values((r) => r.first.scan),
      values((r) => r.first.list),
      values((r) => r.first.persist),
      values((r) => r.restore.visible),
      kind === 'short' ? values((r) => r.scroll.fps) : '—',
    )
    more.push([
      ...prefix,
      values((r) => r.refreshed.scan),
      values((r) => r.refreshed.list),
      values((r) => r.refreshed.persist),
      values((r) => r.restore.paint),
      values((r) => r.restore.select),
    ])
    const mb = 2 ** 20
    memory.push([
      ...prefix,
      values((r) => r.memory.peak / mb),
      values((r) => r.memory.delta / mb),
      values((r) => (r.memory.end - r.memory.baseline) / mb),
    ])
    const summary = (fn) => {
      const a = group.flatMap(fn)
      return a.length ? a.length + ' / ' + Math.max(...a) : '0 / —'
    }
    gaps.push([
      ...prefix,
      summary((r) => r.first.long),
      summary((r) => r.refreshed.long),
      summary((r) => [...r.first.ui, ...r.refreshed.ui]),
      kind === 'short' ? values((r) => r.scroll.maxGap) : '—',
    ])
  }
}
console.log('')
table('批次', '开关', '刷新扫描', '刷新到列表', '刷新保存', '重载 FCP', '重载选目录到首行')
more.forEach((row) => line(...row))
console.log('')
table('批次', '开关', '进程树峰值 MiB', '峰值增量 MiB', '末次保存后增量 MiB')
memory.forEach((row) => line(...row))
console.log('\n长任务按总次数 / 最长毫秒统计，未观察到长任务时无法测出阈值以下的最大时长。\n')
table('批次', '开关', '导入扫描', '刷新扫描', '两次扫描后的展示和保存', '最大帧间隔 ms')
gaps.forEach((row) => line(...row))
console.log('\n## 降级检查\n\n16 首完整歌曲加 1 个损坏 WAV。每项含导入及刷新。\n')
table('条件', 'WASM 请求', 'Worker 成功数', '单曲不支持返回', '成功写入批次', '重载后曲目数')
for (const r of fallback)
  line(
    r.mode,
    r.wasm,
    r.first.parsed + r.refreshed.parsed,
    r.first.unsupported + r.refreshed.unsupported,
    r.first.writes + r.refreshed.writes,
    r.count,
  )
