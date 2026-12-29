import { createHash } from 'node:crypto'
import { build } from 'vite'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import assert from 'node:assert/strict'
import { inChrome } from './chrome.mjs'
import { monitor } from './memory.mjs'
import { install } from './product-page.mjs'
import { distinct, replaceArt } from './distinct.mjs'
import { fixtures } from './fixtures.mjs'
import { longFixtures } from './long-fixtures.mjs'
import { setup } from './setup.mjs'
const result = await build({
  root: process.env.M13_PRODUCT_ROOT || process.cwd(),
  logLevel: 'error',
  build: { write: false },
})
const assets = new Map()
for (const item of [result].flat().flatMap((r) => r.output))
  assets.set('/' + item.fileName, item.code ?? item.source)
const types = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
}
const dir = mkdtempSync(join(tmpdir(), 'm13-product-'))
const meter = join(dir, 'meter')
const suite = process.argv[2] || 'smoke'
const samples = fixtures()
let large, art
const reference = {}
async function run(kind, mode, round) {
  const requests = []
  function serve(url) {
    const path = url.pathname
    if (path === '/') return
    const asset = path === '/library' ? '/index.html' : path
    const body = assets.get(asset)
    if (asset.includes('metadata.worker-') && mode === 'runtime')
      return { type: 'text/javascript', body: "onmessage=()=>{throw Error('模拟线程异常')}" }
    if (asset.includes('metadata.worker-') && mode === 'timeout')
      return { type: 'text/javascript', body: 'self.onmessage=()=>{}' }
    requests.push(asset)
    if (!body || (mode === 'missing' && asset.endsWith('.wasm')))
      return { status: 404, body: '{}', type: 'application/json' }
    return { body, type: types[extname(asset)] || 'application/octet-stream' }
  }
  await inChrome(async (evaluate, { pid, cdp, select }) => {
    const broken = suite === 'fallback' || suite === 'faults' || suite === 'smoke'
    const count = kind === 'short' ? 1000 : kind === 'mixed' ? (broken ? 17 : 16) : 12
    if (kind === 'short')
      await evaluate('(' + setup.toString() + ')(' + JSON.stringify(samples) + ')')
    else {
      large ??= longFixtures(dir)
      await select(large.files[kind])
      await evaluate(`(async()=>{
 const root=await (await navigator.storage.getDirectory()).getDirectoryHandle('library',{create:true})
 for(const f of document.querySelector('input').files){
 const h=await root.getFileHandle(f.name,{create:true})
 const w=await h.createWritable()
 await w.write(f)
 await w.close()
 }
 })()`)
    }
    if (suite === 'distinct') {
      art ??= distinct(dir, samples)
      await select(art)
      await evaluate('(' + replaceArt.toString() + ')()')
    }
    if (broken)
      await evaluate(`(async()=>{
      const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('library')
      const stream=await (await dir.getFileHandle('bad.wav',{create:true})).createWritable()
      await stream.write('broken')
      await stream.close()
    })()`)
    if (mode === 'off')
      await evaluate("localStorage.setItem('siren.experimental.wasmMetadata','0')")
    await cdp('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 850,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await cdp('Page.enable')
    await cdp('Page.addScriptToEvaluateOnNewDocument', {
      source: '(' + install.toString() + ')(' + JSON.stringify(mode) + ')',
    })
    async function navigate() {
      await cdp('Page.navigate', { url: 'https://m13.test/library' })
      for (let i = 0; i < 200; i++) {
        await new Promise((r) => setTimeout(r, 20))
        if (
          await evaluate("!!globalThis.product && !!document.querySelector('.tabs')").catch(
            () => false,
          )
        )
          return
      }
      throw Error(
        '页面未加载 ' +
          JSON.stringify(await evaluate('[typeof product, document.body.innerText.slice(0,200)]')),
      )
    }
    await navigate()
    const { output, memory } = await monitor(meter, pid, async (measure) => {
      const first = await measure(() => evaluate('product.scan(' + count + ')'))
      const refreshed = await measure(() => evaluate('product.scan(' + count + ',true)'))
      const more = []
      if (suite === 'repeat') {
        for (let j = 0; j < 4; j++) {
          const batch = await measure(() => evaluate('product.scan(' + count + ',true)'))
          assert.equal(batch.writes, 1)
          assert.equal(batch.closed, batch.created)
          assert.equal(batch.parsed, mode === 'on' ? count : 0)
          more.push(batch)
        }
      }
      return { first, refreshed, ...(more.length ? { more } : {}) }
    })
    const { rows, root } = await evaluate('product.snapshot()')
    const fingerprint = createHash('sha256').update(JSON.stringify(rows)).digest('hex')
    const fieldsHash = createHash('sha256')
      .update(JSON.stringify(rows.map((t) => ({ ...t, coverUrl: undefined }))))
      .digest('hex')
    const uniqueCovers = new Set(rows.map((t) => t.coverUrl).filter(Boolean)).size
    if (suite === 'pilot')
      console.error({ fieldsHash, uniqueCovers, example: rows.find((t) => t.coverUrl) })
    const covers = rows.filter((r) => r.coverUrl).length
    const wasm = requests.filter((s) => s.endsWith('.wasm')).length
    if (suite === 'smoke') console.error({ requests, output, covers })
    for (const s of [output.first, output.refreshed]) {
      assert.equal(s.writes, 1)
      assert.equal(s.created, s.closed)
      assert.equal(s.parsed, mode === 'on' ? count - Number(broken) : 0)
      assert.equal(s.unsupported, Number(broken && mode === 'on'))
    }
    assert.equal(covers, kind === 'short' ? 334 : kind === 'mixed' ? 4 : 12)
    assert.equal(rows.length, count)
    assert.equal(new Set(rows.map((r) => r.id)).size, count)
    if (mode === 'off' || mode === 'denied') assert.equal(wasm, 0)
    if (broken) assert.equal(rows.find((t) => t.nativeId === 'bad.wav')?.duration, 0)
    const scroll = kind === 'short' ? await evaluate('product.scroll()') : null
    await navigate()
    const restore = await evaluate('product.restore(' + count + ')')
    const saved = await evaluate('product.snapshot()')
    assert.equal(saved.root, root)
    assert.deepEqual(saved.rows, rows)
    reference[kind] ??= rows
    let titles = 0
    for (const [i, row] of rows.entries()) {
      const expected = reference[kind][i]
      if (row.title !== expected.title) {
        assert.equal(kind, 'short')
        assert.equal(row.format, 'wav')
        assert.ok([row.title, expected.title].includes('合成测试2'))
        titles++
      }
      assert.deepEqual({ ...row, title: expected.title }, expected)
    }
    console.log(
      JSON.stringify(
        {
          round,
          kind,
          mode,
          wasm,
          count,
          covers,
          titles,
          fingerprint,
          fieldsHash,
          uniqueCovers,
          ...output,
          scroll,
          restore,
          memory,
        },
        (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v),
      ),
    )
  }, serve)
}
try {
  execFileSync('clang', [
    '-O2',
    '-Wall',
    '-Wextra',
    '-Werror',
    'tests/wasm/footprint.c',
    '-o',
    meter,
  ])
  if (suite === 'repeat') for (const mode of ['off', 'on']) await run('short', mode, 1)
  else if (suite === 'distinct') for (const mode of ['off', 'on']) await run('short', mode, 1)
  else if (suite === 'pilot') await run('short', 'on', 0)
  else if (suite === 'smoke') await run('mixed', 'on', 0)
  else if (suite === 'faults') {
    for (const mode of ['off', 'runtime', 'timeout']) await run('mixed', mode, 1)
  } else if (suite === 'fallback')
    for (const mode of ['off', 'denied', 'missing', 'worker-fail', 'on'])
      await run('mixed', mode, 1)
  else
    for (let round = 1; round <= 4; round++) {
      for (const kind of suite === 'thousand' ? ['short'] : ['short', 'mixed', 'cover']) {
        for (const mode of round % 2 ? ['off', 'on'] : ['on', 'off']) await run(kind, mode, round)
      }
    }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
