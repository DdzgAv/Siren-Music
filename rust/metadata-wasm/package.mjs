// 可选构建。普通前端安装、构建和离线播放无需 Rust。
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const target = join(dir, 'target')
execFileSync(
  'cargo',
  [
    'build',
    '--release',
    '--locked',
    '--features',
    'ranges',
    '--target',
    'wasm32-unknown-unknown',
    '--target-dir',
    target,
  ],
  { cwd: dir, stdio: 'inherit' },
)
const bytes = readFileSync(join(target, 'wasm32-unknown-unknown/release/metadata_wasm.wasm'))
const module = new WebAssembly.Module(bytes)
if (!WebAssembly.Module.exports(module).some((e) => e.name === 'parse_ranges'))
  throw Error('缺少分段解析入口')
writeFileSync(new URL('../../src/adapters/wasm/metadata.wasm', import.meta.url), bytes)
