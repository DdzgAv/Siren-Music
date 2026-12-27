import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)))
const run = join(root, '.run')
const services = {
  'kugou-api': [
    3000,
    process.env.KUGOU_API_DIR || join(process.env.HOME, 'Desktop/KuGouMusicApi'),
    process.execPath,
    'app.js',
  ],
  bff: [8787, join(root, 'server'), '.venv/bin/python', '-m', 'bff'],
  vite: [
    8080,
    root,
    process.execPath,
    'node_modules/vite/bin/vite.js',
    '--port',
    '8080',
    '--strictPort',
  ],
}

function query(program, args) {
  const result = spawnSync(program, args, {
    encoding: 'utf8',
    env: { ...process.env, LC_ALL: 'C' },
  })
  if (result.error) throw result.error
  if (result.status === 1 && !result.stdout && !result.stderr) return ''
  if (result.status !== 0 || result.stderr) throw new Error(program + ' 查询失败，已跳过')
  return result.stdout.trimEnd()
}

function listeners(port) {
  const output = query('lsof', ['-nP', '-a', '-iTCP:' + port, '-sTCP:LISTEN', '-t'])
  if (!output) return []
  const ids = [...new Set(output.split('\n'))]
  if (ids.some((id) => !/^[1-9]\d*$/.test(id))) throw new Error('无法识别监听进程')
  return ids.map(Number)
}

// 只接受直接启动的监听者。绑定启动时间、命令、目录和本项目日志，避免复用旧 PID。
function identity(name, pid, registering = false) {
  const [port, cwd] = services[name]
  if (!Number.isSafeInteger(pid) || pid <= 1) return
  const ids = listeners(port)
  if (ids.length !== 1 || ids[0] !== pid) return
  const files = query('lsof', ['-nP', '-a', '-p', String(pid), '-d', 'cwd,1', '-Fn'])
  const lines = files.split('\n')
  // 自定义上游路径只需在启动时提供。后续核对已保存的完整目录指纹。
  if (!lines.includes('fcwd') || !lines.includes('n' + join(run, name + '.log'))) return
  if (registering && !lines.includes('n' + realpathSync(cwd))) return
  const command = query('ps', ['-ww', '-p', String(pid), '-o', 'lstart=,command='])
  if (!command) return
  return createHash('sha256')
    .update(JSON.stringify([name, port, pid, files, command]))
    .digest('hex')
}

function record(name) {
  try {
    return JSON.parse(readFileSync(join(run, name + '.owner.json'), 'utf8'))
  } catch {
    return null
  }
}

function owned(name, owner) {
  return typeof owner?.signature === 'string' && owner.signature === identity(name, owner.pid)
}

async function start(name) {
  const [port, cwd, executable, ...args] = services[name]
  if (listeners(port).length) throw new Error('端口已被占用，取消启动')
  mkdirSync(run, { recursive: true })
  const log = openSync(join(run, name + '.log'), 'w')
  const child = spawn(executable, args, { cwd, detached: true, stdio: ['ignore', log, log] })
  closeSync(log)
  let failure
  child.on('error', (error) => {
    failure = error
  })
  child.unref()
  for (let i = 0; i < 100; i++) {
    await delay(100)
    if (failure) throw failure
    if (child.exitCode !== null || child.signalCode) break
    const signature = identity(name, child.pid, true)
    if (!signature) continue
    const file = join(run, name + '.owner.json')
    const tmp = file + '.' + process.pid
    writeFileSync(tmp, JSON.stringify({ pid: child.pid, signature }), { flag: 'wx', mode: 0o600 })
    renameSync(tmp, file)
    return
  }
  throw new Error(name + ' 未能确认监听归属，未接管，请检查日志')
}

async function stop(name) {
  const owner = record(name)
  if (!owned(name, owner)) {
    console.log(name + ' 未运行或无法确认归属，跳过')
    return
  }
  process.kill(owner.pid, 'SIGTERM')
  for (let i = 0; i < 50; i++) {
    await delay(100)
    if (!query('ps', ['-p', String(owner.pid), '-o', 'pid='])) {
      console.log(name + ' 已停止')
      return
    }
  }
  throw new Error(name + ' 尚未退出，不强制终止')
}

const [, , action, name] = process.argv
try {
  if (action === 'stop' || action === 'status') {
    for (const key of Object.keys(services)) {
      if (action === 'stop') await stop(key)
      else {
        const [port] = services[key]
        const state = !listeners(port).length
          ? '未监听'
          : owned(key, record(key))
            ? '本项目托管'
            : '端口占用，未托管'
        console.log(key, port, state)
      }
    }
  } else if (Object.hasOwn(services, name)) {
    if (action === 'start') await start(name)
    else if (action === 'busy') console.log(listeners(services[name][0]).length ? 'yes' : 'no')
    else throw new Error('未知操作')
  } else throw new Error('未知服务')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
