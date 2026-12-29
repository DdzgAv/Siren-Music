import { fixtures } from './fixtures.mjs'
import { resolve } from 'node:path'
import { build } from 'vite'
import { inChrome } from './chrome.mjs'
import { setup } from './setup.mjs'

async function bundle(diagnostic) {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    resolve: { alias: { '@': resolve('src') } },
    plugins: diagnostic
      ? [
          {
            name: 'diagnostic',
            enforce: 'pre',
            transform(code, id) {
              if (!id.endsWith('/sources/local/scanner.ts')) return
              for (const [from, to] of [
                ['await item.handle.getFile()', 'await globalThis.probe.read(item.handle)'],
                ['await session.parse(file)', 'await globalThis.probe.parse(file)'],
                [
                  'await new Promise((resolve) => setTimeout(resolve, 0))',
                  'await globalThis.probe.yieldTask()',
                ],
              ]) {
                if (!code.includes(from)) throw Error('扫描器已变化，请核对诊断位置')
                code = code.replace(from, to)
              }
              return code
            },
          },
        ]
      : [],
    build: {
      write: false,
      target: 'esnext',
      lib: { entry: resolve('tests/wasm/measure.mjs'), formats: ['iife'], name: 'Benchmark' },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  })
  return result[0].output[0].code
}
const samples = fixtures()
const base = await bundle(false)
const diag = await bundle(true)
let reference
for (let round = 1; round <= 3; round++) {
  await inChrome(async (evaluate) => {
    await evaluate("localStorage.setItem('siren.experimental.wasmMetadata','0')")
    const sizes = await evaluate('(' + setup.toString() + ')(' + JSON.stringify(samples) + ')')
    async function load(code) {
      return evaluate(
        '(()=>{const t=performance.now();' + code + '\nreturn performance.now()-t})()',
      )
    }
    const loadMs = await load(base)
    async function measure(variant) {
      const { order, ...stats } = await evaluate('measure(' + JSON.stringify(variant) + ')')
      reference ??= JSON.stringify(order)
      if (reference !== JSON.stringify(order)) throw Error('样本顺序变化')
      console.log(
        JSON.stringify({ round, sizes, loadMs, ...stats }, (_, v) =>
          typeof v === 'number' ? Math.round(v * 1000) / 1000 : v,
        ),
      )
    }
    await measure('first')
    await measure('repeat')
    await load(diag)
    const variants = ['instrumented', 'skipTimer', 'skipParse']
    if (round === 2) await measure('memory')
    for (let i = 0; i < 3; i++) await measure(variants[(i + round - 1) % 3])
    if (round !== 2) await measure('memory')
  })
}
