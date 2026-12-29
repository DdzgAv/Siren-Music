import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { bundle } from './bundle.mjs'
import { fixtures } from './fixtures.mjs'
import { setup } from './setup.mjs'
import { inChrome } from './chrome.mjs'

const ranged = process.argv.includes('--ranges')
const root = 'rust/metadata-wasm'
execFileSync(
  'cargo',
  [
    'build',
    '--locked',
    '--release',
    ...(ranged ? ['--features', 'ranges'] : []),
    '--target',
    'wasm32-unknown-unknown',
  ],
  {
    cwd: root,
  },
)
const wasm = readFileSync(root + '/target/wasm32-unknown-unknown/release/metadata_wasm.wasm')
const samples = fixtures()
const page = await bundle('page', 'A')
const workers = { A: '' }
for (const mode of ranged ? 'CDE' : 'BCD') workers[mode] = await bundle('worker', mode)
let reference
function verify(rows) {
  reference ??= rows
  assert.equal(new Set(rows.map((t) => t.id)).size, 1000)
  assert.equal(rows.filter((t) => t.cover).length, 334)
  let mismatch = 0,
    wrongTitle = 0
  const differences = {},
    examples = {}
  for (const [i, t] of rows.entries()) {
    const id = parseInt(t.nativeId.split('/').pop()),
      kind = id % 6
    assert.equal(t.format, samples[kind].ext)
    assert.equal(t.sampleRate, 44100)
    assert.equal(t.artist, kind === 5 ? '未知艺术家' : 'M13')
    assert.equal(t.album, kind === 5 ? '未知专辑' : 'Benchmark')
    assert.equal(t.bitsPerSample, kind % 3 === 0 ? undefined : 16)
    assert.equal(t.bitrate, [192000, 4876, 1411200][kind % 3])
    assert.ok(Math.abs(t.duration - 2) < 0.15)
    assert.equal(Boolean(t.cover), kind < 2)
    if (t.title !== (kind === 5 ? String(id) : '合成测试' + kind)) wrongTitle++
    const expected = reference[i]
    assert.equal(t.id, expected.id)
    let different = false
    for (const key of new Set([...Object.keys(t), ...Object.keys(expected)])) {
      if (t[key] === expected[key]) continue
      different = true
      differences[key] = (differences[key] ?? 0) + 1
      examples[key] ??= [expected[key], t[key]]
    }
    if (different) mismatch++
  }
  return { mismatch, wrongTitle, differences, examples, covers: 334, tracks: rows.length }
}
for (const [index, sequence] of (ranged
  ? ['AECD', 'ECDA', 'CDAE', 'DAEC']
  : ['ABCD', 'BCDA', 'CDAB', 'DABC']
).entries()) {
  for (const mode of sequence) {
    await inChrome(async (evaluate) => {
      const sizes = await evaluate('(' + setup.toString() + ')(' + JSON.stringify(samples) + ')')
      assert.deepEqual(sizes, [73880, 33831, 352930, 49632, 9561, 352878])
      await evaluate(
        'globalThis.workerCode=' +
          JSON.stringify(workers[mode]) +
          ';globalThis.binary=Uint8Array.fromBase64("' +
          (['C', 'E'].includes(mode) ? wasm.toString('base64') : '') +
          '");void 0',
      )
      await evaluate(page + '\n;void 0')
      const pair = []
      for (const cold of [true, false]) {
        const { rows, ...timings } = await evaluate(`bench("${mode}",${cold})`)
        pair.push({ ...timings, ...verify(rows) })
      }
      const { cancelled, corruptFallback, rows } = await evaluate(`edges("${mode}")`)
      assert.equal(cancelled, 0)
      assert.equal(corruptFallback, ['C', 'E'].includes(mode) ? 1 : 0)
      assert.equal(rows.length, 3)
      assert.equal(rows[1].duration, 0)
      assert.notEqual(rows[0].id, rows[2].id)
      assert.equal(rows[2].title, '合成测试3')
      console.log(
        JSON.stringify(
          {
            round: index + 1,
            mode,
            workerBytes: Buffer.byteLength(workers[mode]),
            binaryBytes: ['C', 'E'].includes(mode) ? wasm.length : 0,
            corruptFallback,
            cancelled,
            pair,
          },
          (_, v) => (typeof v === 'number' ? Math.round(v * 10000) / 10000 : v),
        ),
      )
    })
  }
}
