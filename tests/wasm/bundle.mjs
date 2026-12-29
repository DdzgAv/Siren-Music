import { resolve } from 'node:path'
import { build } from 'vite'

export async function bundle(name, mode) {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    resolve: { alias: { '@': resolve('src') } },
    define: {
      __RANGES__: String(mode === 'E'),
      __RUST__: String(mode === 'C' || mode === 'E'),
      __BULK__: String(['C', 'D'].includes(mode)),
    },
    plugins: [
      {
        name: 'm13-only',
        enforce: 'pre',
        transform(code, id) {
          function replace(a, b) {
            if (!code.includes(a)) throw Error('源文件变化，请核对实验入口')
            code = code.replace(a, b)
          }
          if (id.endsWith('/sources/local/scanner.ts'))
            replace('await session.parse(file)', 'await globalThis.route(file)')
          if (name === 'worker' && id.endsWith('/services/metadata.ts')) {
            replace(
              'const blob = new Blob([new Uint8Array(picture.data)], { type: picture.format })',
              'const blob = {data:picture.data,type:picture.format}',
            )
            replace('return URL.createObjectURL(blob)', 'return blob')
            if (mode === 'D') {
              replace('import { parseBlob,', 'import { parseBuffer,')
              replace('await parseBlob(file,', 'await parseBuffer(file, undefined,')
            }
          }
          return code
        },
      },
    ],
    build: {
      write: false,
      target: 'esnext',
      lib: { entry: resolve('tests/wasm/' + name + '.mjs'), formats: ['iife'], name: 'Compare' },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  })
  return result[0].output[0].code
}
