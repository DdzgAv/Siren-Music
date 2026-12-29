import { mkdtempSync, rmSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { longFixtures } from './long-fixtures.mjs'
import { bundle } from './bundle.mjs'
import { inChrome } from './chrome.mjs'
import { monitor } from './memory.mjs'

const dir = mkdtempSync(join(tmpdir(), 'm13-long-'))
function compile(stress, ranged = false) {
  const root = 'rust/metadata-wasm'
  execFileSync(
    'cargo',
    [
      'build',
      '--locked',
      '--release',
      '--target',
      'wasm32-unknown-unknown',
      ...(ranged ? ['--features', 'ranges'] : []),
      ...(stress ? ['--features', 'stress', '--target-dir', join(dir, 'target')] : []),
    ],
    { cwd: root },
  )
  return readFileSync(
    join(stress ? dir : root, 'target/wasm32-unknown-unknown/release/metadata_wasm.wasm'),
  ).toString('base64')
}
const print = (data) =>
  console.log(JSON.stringify(data, (_, v) => (typeof v === 'number' ? Number(v.toFixed(8)) : v)))
async function main() {
  const meter = join(dir, 'meter')
  execFileSync('clang', [
    '-O2',
    '-Wall',
    '-Wextra',
    '-Werror',
    'tests/wasm/footprint.c',
    '-o',
    meter,
  ])
  const baseline = process.argv.includes('--baseline')
  const sustained = process.argv.includes('--sustained')
  const ranged = process.argv.includes('--ranges')
  const verify = process.argv.includes('--verify-covers')
  if (verify) assert.ok(sustained && ranged && !baseline)
  const rangeBin = ranged ? compile(false, true) : null
  const bins = baseline ? {} : { 32: compile(false), 96: compile(true) }
  const page = await bundle('stress-page', 'A')
  const workers = {
    A: '',
    E: await bundle('worker', 'E'),
    C: await bundle('worker', 'C'),
    D: await bundle('worker', 'D'),
  }
  const { files, info } = longFixtures(dir)
  print({ info })
  const scenarios = sustained
    ? ['cover', 'mixed', 'guard']
    : ['wav', 'flac', 'vbr', 'cover', 'mixed', 'guard']
  if (baseline || ranged) scenarios.pop()
  if (verify) scenarios.splice(1)
  const reference = {}
  for (let round = 1; round <= (sustained ? 3 : 4); round++) {
    for (const [index, kind] of scenarios.entries()) {
      const limit = kind === 'guard' ? 32 : 96
      const paths = files[kind] ?? files.mixed
      const sizes = paths.map((f) => statSync(f).size)
      const expected = sizes.filter((s) => s > limit * 2 ** 20).length
      const sequences =
        sustained && !verify ? ['ECD', 'CDE', 'DEC'] : ['EACD', 'ACDE', 'CDEA', 'DEAC']
      const order = ranged
        ? sequences[(round - 1 + index) % sequences.length]
        : baseline
          ? 'A'
          : (index + round) % 2
            ? 'CD'
            : 'DC'
      for (const mode of order) {
        await inChrome(async (evaluate, { pid, select }) => {
          await select(paths)
          await evaluate(
            'globalThis.workerCode=' +
              JSON.stringify(workers[mode]) +
              ';globalThis.binary=Uint8Array.fromBase64("' +
              (mode === 'E' ? rangeBin : mode === 'C' ? bins[limit] : '') +
              '");void 0',
          )
          await evaluate(page + '\n;void 0')
          assert.deepEqual(await evaluate(`prepare("${mode}",${limit})`), sizes)
          const { output, memory } = await monitor(meter, pid, async (measure) => {
            const times = []
            for (let i = 0; i < (sustained ? 20 : 4); i++) {
              const stats = await measure(() =>
                evaluate(`scan(${i === 0},${verify ? JSON.stringify(info.art.sha) : 'null'})`),
              )
              if (verify) assert.equal(stats.verified, paths.length)
              assert.equal(stats.count, paths.length)
              assert.equal(stats.fallback, expected)
              if (mode !== 'A') {
                assert.ok(stats.reserved <= stats.budget)
                if (mode === 'E') assert.ok(stats.bytes <= stats.count * 524288)
              }
              times.push(stats)
            }
            return times
          })
          const { rows, tasks } = await evaluate('results()')
          const times = output.map(({ start, end, ...r }) => ({
            ...r,
            longTasks: tasks.filter(([t, d]) => t < end && t + d > start).map((t) => t[1]),
          }))
          const fields = {}
          const coverIssues = []
          for (const [i, row] of rows.entries()) {
            const name = row.nativeId.replace(/^\d+-/, '')
            assert.equal(row.id, 'local:/stress/' + row.nativeId)
            assert.equal(row.fileSize, sizes[i])
            assert.equal(row.sampleRate, 48000)
            assert.equal(row.title, 'Noise')
            assert.ok(Math.abs(row.duration - 240) < 1)
            if (row.fetchRetry) {
              coverIssues.push({ i, failed: !!row.fetchFailed })
              delete row.fetchRetry
              if (row.fetchFailed) continue
            }
            assert.equal(row.cover, name === 'art.mp3' ? info.art.sha : undefined)
            const rest = { ...row }
            for (const key of ['id', 'nativeId']) delete rest[key]
            if (fields[name]) assert.deepEqual(fields[name], rest)
            fields[name] = rest
          }
          const key = kind + mode
          reference[key] ??= fields
          if (!coverIssues.length) assert.deepEqual(reference[key], fields)
          print({
            round,
            kind,
            mode,
            limit,
            times,
            memory,
            coverIssues,
            ...(round === 1 ? { fields } : {}),
          })
        })
      }
    }
  }
}
try {
  await main()
} finally {
  rmSync(dir, { recursive: true, force: true })
}
