import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

async function reserve() {
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}

test('只停止本轮直接启动的监听进程，忽略旧记录和已被其他应用接管的端口', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'wmp services-'))
  const scripts = join(root, 'scripts')
  const run = join(root, '.run')
  const api = join(root, 'api')
  const servers = await Promise.all([reserve(), reserve(), reserve()])
  const ports = servers.map((s) => s.address().port)
  const [upstream, gateway, frontend] = ports
  t.after(() => {
    for (const server of servers) if (server.listening) server.close()
    rmSync(root, { recursive: true, force: true })
  })
  for (const dir of [
    scripts,
    run,
    api + '/node_modules',
    root + '/server/.venv/bin',
    root + '/node_modules/vite/bin',
  ]) {
    mkdirSync(dir, { recursive: true })
  }
  // 只运行临时副本，不允许测试读取开发项目的托管记录。
  for (const file of ['services.mjs', 'dev-all.sh', 'stop-all.sh', 'status-all.sh']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    const copy = source.replace(
      /3000|8787|8080/g,
      (p) => ({ 3000: upstream, 8787: gateway, 8080: frontend })[p],
    )
    writeFileSync(join(scripts, file), copy, { mode: 0o755 })
  }
  const fixture = (port) =>
    `require('node:net').createServer().listen(${port},'127.0.0.1');setTimeout(()=>process.exit(),20000)`
  writeFileSync(join(api, 'app.js'), fixture(upstream))
  writeFileSync(join(root, 'node_modules/vite/bin/vite.js'), fixture(frontend))
  writeFileSync(join(root, 'server/mock.cjs'), fixture(gateway))
  writeFileSync(join(root, 'server/.venv/bin/python'), '#!/bin/sh\nexec node mock.cjs\n', {
    mode: 0o755,
  })
  for (const cmd of ['uv', 'curl'])
    writeFileSync(join(scripts, cmd), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  const invoke = (file) =>
    execFileSync('bash', [join(scripts, file + '-all.sh')], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, KUGOU_API_DIR: api, PATH: scripts + ':' + process.env.PATH },
    })
  // 三个端口均由测试进程占用，旧 PID 文件即使命中真实监听者也不能触发信号。
  writeFileSync(join(run, 'vite.pid'), String(process.pid))
  assert.match(invoke('dev'), /端口占用，未托管/)
  assert.equal((invoke('stop').match(/跳过/g) ?? []).length, 3)
  await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))))
  assert.equal((invoke('dev').match(/本项目托管/g) ?? []).length, 3)
  const file = join(run, 'vite.owner.json')
  const original = readFileSync(file, 'utf8')
  const owner = JSON.parse(original)
  writeFileSync(file, JSON.stringify({ ...owner, signature: 'stale' }))
  assert.match(invoke('stop'), /vite .*跳过/)
  assert.match(invoke('status'), /vite .*未托管/)
  writeFileSync(file, original)
  assert.match(invoke('stop'), /vite 已停止/)
  assert.equal((invoke('status').match(/未监听/g) ?? []).length, 3)
  await new Promise((resolve) => servers[2].listen(frontend, '127.0.0.1', resolve))
  for (const invalid of [
    original,
    '{',
    JSON.stringify({ ...owner, pid: process.pid }),
    JSON.stringify({ ...owner, pid: -1 }),
  ]) {
    writeFileSync(file, invalid)
    assert.equal((invoke('stop').match(/跳过/g) ?? []).length, 3)
  }
})
