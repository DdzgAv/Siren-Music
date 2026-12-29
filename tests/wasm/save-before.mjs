// 在临时副本中只替换本轮优化的两个入口，保留上阶段默认关闭的 WASM 适配器和扫描器。
import { cpSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
const suite = process.argv[2] ?? 'thousand'
if (!['thousand', 'repeat', 'distinct'].includes(suite)) throw Error('未知回归场景')
const before = mkdtempSync(join(tmpdir(), 'm13-before-'))
try {
  for (const name of ['src', 'package.json', 'vite.config.ts', 'tsconfig.json', 'index.html']) {
    cpSync(name, join(before, name), { recursive: true })
  }
  for (const path of ['src/services/cover-cache.ts', 'src/components/library/TrackList.vue']) {
    writeFileSync(join(before, path), execFileSync('git', ['show', 'c7d1247:' + path]))
  }
  symlinkSync(resolve('node_modules'), join(before, 'node_modules'), 'dir')
  execFileSync(process.execPath, ['tests/wasm/product.mjs', suite], {
    env: { ...process.env, M13_PRODUCT_ROOT: before },
    stdio: 'inherit',
  })
} finally {
  rmSync(before, { recursive: true, force: true })
}
