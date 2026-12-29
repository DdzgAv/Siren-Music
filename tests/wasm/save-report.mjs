import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const prefix = process.argv[2] ?? ''
function read(file) {
  return readFileSync(new URL(prefix + file + '.jsonl', import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
}
const mb = 2 ** 20
const fmt = (x) => (Math.round(x * 100 + 1e-7) / 100).toFixed(2)
function range(values) {
  const sorted = values.toSorted((a, b) => a - b)
  if (sorted.length === 1) return fmt(sorted[0])
  assert.equal(sorted.length, 4)
  return fmt((sorted[1] + sorted[2]) / 2) + ' (' + fmt(sorted[0]) + '–' + fmt(sorted[3]) + ')'
}
function print(...cells) {
  console.log('|' + cells.join('|') + '|')
}
function table(...cells) {
  print(...cells)
  print(...cells.map(() => '---'))
}
function validate(r, old) {
  assert.equal(r.count, 1000)
  assert.equal(r.covers, 334)
  assert.equal(r.wasm, r.mode === 'on' ? r.memory.phases.length : 0)
  assert.ok(r.scroll.peak > 50000)
  assert.equal(r.scroll.probes[1][1], 1000)
  assert.equal(r.scroll.probes[2][0], 1)
  assert.ok(r.memory.samples > 100)
  for (const stage of [r.first, r.refreshed, ...(r.more ?? [])]) {
    assert.equal(stage.writes, 1)
    assert.equal(stage.closed, stage.created)
    assert.equal(stage.parsed, r.mode === 'on' ? 1000 : 0)
    assert.equal(stage.unsupported, 0)
    assert.ok(old ? stage.mounted === 1000 : stage.mounted > 0 && stage.mounted < 100)
  }
}
const readAfter = read('save-after')
assert.equal(readAfter.length, 24)
const before = read('save-before')
const after = readAfter.filter((r) => r.kind === 'short')
assert.equal(before.length, 8)
assert.equal(after.length, 8)
const tags = { off: '默认 TS', on: 'Rust 开启' }
const info = [],
  perf = [],
  usage = []
function detail(mode, tag, group) {
  const key = [tags[mode], tag]
  const metric = (fn) => range(group.map(fn))
  const batches = group.flatMap((r) => [r.first, r.refreshed])
  const tasks = (what) => {
    const list = batches.flatMap((s) => s[what])
    return list.length ? list.length + ' / ' + Math.max(...list) : '0 / —'
  }
  info.push([
    ...key,
    metric((r) => (r.memory.end - r.memory.baseline) / mb),
    metric((r) => r.memory.delta / mb),
    metric((r) => r.memory.peak / mb),
  ])
  perf.push([
    ...key,
    metric((r) => r.first.persist),
    metric((r) => r.refreshed.persist),
    metric((r) => r.first.select),
    metric((r) => r.first.list),
    metric((r) => r.restore.visible),
    metric((r) => r.scroll.fps),
  ])
  usage.push([
    ...key,
    metric((r) => r.first.mounted),
    metric((r) => r.first.encodes),
    metric((r) => r.refreshed.encodes),
    tasks('long'),
    tasks('ui'),
    tasks('duringSelect'),
  ])
}
for (const mode of ['off', 'on']) {
  const a = before.filter((r) => r.mode === mode),
    b = after.filter((r) => r.mode === mode)
  for (const group of [a, b]) {
    assert.deepEqual(
      group.map((r) => r.round),
      [1, 2, 3, 4],
    )
    for (const r of group) {
      validate(r, group === a)
      assert.equal(r.fingerprint, a[0].fingerprint)
    }
  }
  detail(mode, '前', a)
  detail(mode, '后', b)
}
console.log(
  '# 千首曲库保存与列表回归明细\n\n[方法和结论](SAVE.md)。同一开关下比较优化前后，4 轮中位数（最小–最大）。保存后增量为最后一次刷新显示并保存后的物理占用减去进入本地管理前基线。\n',
)
table('路径', '版本', '保存后增量 MiB', '峰值增量 MiB', '绝对峰值 MiB')
info.forEach((row) => print(...row))
console.log('\n耗时单位 ms。保存从点击计到 IndexedDB 写事务完成，已含扫描。\n')
table(
  '路径',
  '版本',
  '导入保存',
  '刷新保存',
  '选目录到列表',
  '导入到列表',
  '重载到列表',
  '滚动 fps',
)
perf.forEach((row) => print(...row))
console.log(
  '\n每组 4 次导入与 4 次刷新。长任务按次数 / 最长 ms 汇总，选目录到首行是后处理的子区间。\n',
)
table(
  '路径',
  '版本',
  '挂载行数',
  '首次编码',
  '刷新编码',
  '扫描长任务',
  '展示与保存长任务',
  '选目录到首行长任务',
)
usage.forEach((row) => print(...row))
console.log('\n## 334 张不同封面，单轮补充对照\n')
const unique = [read('distinct-before'), read('distinct-after')]
table(
  '路径',
  '版本',
  '保存后增量 MiB',
  '峰值增量 MiB',
  '导入保存 ms',
  '刷新保存 ms',
  '首次编码',
  '刷新编码',
  '展示与保存长任务',
)
for (const mode of ['off', 'on']) {
  const pair = unique.map((group) => group.find((r) => r.mode === mode))
  assert.equal(pair[0].fingerprint, pair[1].fingerprint)
  for (const [i, r] of pair.entries()) {
    validate(r, i === 0)
    assert.equal(r.uniqueCovers, 334)
    print(
      tags[mode],
      i ? '后' : '前',
      fmt((r.memory.end - r.memory.baseline) / mb),
      fmt(r.memory.delta / mb),
      r.first.persist,
      r.refreshed.persist,
      r.first.encodes,
      r.refreshed.encodes,
      [...r.first.ui, ...r.refreshed.ui].length,
    )
  }
}
const faults = read('save-after-faults')
assert.deepEqual(
  faults.map((r) => r.mode),
  ['off', 'runtime', 'timeout'],
)
for (const r of faults) {
  assert.equal(r.count, 17)
  assert.equal(r.fingerprint, faults[0].fingerprint)
  for (const stage of [r.first, r.refreshed]) {
    assert.equal(stage.closed, stage.created)
    assert.equal(stage.writes, 1)
    assert.equal(stage.parsed, 0)
  }
}
