// 仅在本机展示已记录的进度，不写文件、索引或提交。
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, lstatSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const git = (...args) =>
  execFileSync('git', ['--no-optional-locks', '-c', 'core.quotePath=false', ...args], {
    cwd: root,
    encoding: 'utf8',
  }).trimEnd()
const read = (file) => readFileSync(join(root, file), 'utf8')
const records = {
  '00': '开发进度.md',
  '01': 'docs/前端开发进度.md',
  '02': 'docs/后端开发进度.md',
  '05': 'docs/thesis/进度.md',
  '06': 'docs/defense/进度.md',
  '07': 'docs/tasks/M13-01-rust-wasm.md',
}
const role = process.argv[2]
if (role && !/^0[0-7]$/.test(role)) {
  console.error('用法：node scripts/resume.mjs [00–07]')
  process.exit(1)
}
console.log(git('status', '--short', '--branch', '--untracked-files=no'))
console.log(git('log', '-3', '--oneline'))
// 强制退出时进度页可能来不及更新，直接读取工作树，包括尚未加入 Git 的源码。
const paths = new Set()
for (const args of [
  ['diff', '--no-ext-diff', '--no-renames', '--name-only', '-z'],
  ['diff', '--cached', '--no-renames', '--name-only', '-z'],
  ['ls-files', '--others', '--exclude-standard', '-z'],
]) {
  for (const name of git(...args).split('\0')) {
    if (
      (/^(src|server|tests|rust|scripts|docs)\//.test(name) &&
        !/^docs\/(thesis|feature-shots)\//.test(name) &&
        /\.(ts|js|vue|css|mjs|py|rs|toml|md|sh|wasm)$/.test(name)) ||
      /^[^/]+\.(md|ts|js|json|yaml)$/.test(name)
    )
      paths.add(name)
  }
}
const changes = [...paths]
  .map((name) => {
    try {
      return { name, time: lstatSync(join(root, name)).mtimeMs }
    } catch {
      return { name, time: 0 }
    }
  })
  .sort((a, b) => b.time - a.time)
if (changes.length) {
  console.log('工作区待核对文件（含新增，按修改时间排列，时间不代表归属）', changes.length)
  for (const { name, time } of changes.slice(0, 25)) {
    console.log(time ? new Date(time).toLocaleString('zh-CN') : '已删除或不可读', name)
  }
  if (changes.length > 25) console.log('更多文件见 git status --short --branch')
}

const cards = readdirSync(join(root, 'docs/tasks'))
  .filter((name) => name.endsWith('.md'))
  .map((name) => 'docs/tasks/' + name)

for (const id of role ? [role] : ['00', '01', '02', '03', '04', '05', '06', '07']) {
  const marker = '## 检查点 ' + id + ' · '
  const files = records[id]
    ? [records[id]]
    : cards.filter((file) =>
        read(file)
          .split('\n')
          .some((line) => line.startsWith(marker)),
      )
  if (!files.length) console.log(id, '暂无标准检查点，按任务名查 docs/tasks/')
  for (const file of files) {
    if (!existsSync(join(root, file))) {
      console.log(id, file, '尚未建立')
      continue
    }
    const sections = read(file).split(/^## /m).slice(1)
    const latest = (
      records[id] ? sections[0] : sections.find((s) => s.startsWith(marker.slice(3)))
    )?.trim()
    const standard = latest?.startsWith(marker.slice(3))
    console.log('\n' + id, file, standard ? '' : '旧格式，核对原文及后续提交')
    if (latest) console.log(latest.slice(0, 900))
    const updated = lstatSync(join(root, file)).mtimeMs
    const newer = changes.filter((c) => c.name !== file && (!c.time || c.time > updated))
    if (newer.length) {
      console.log(
        '记录后有修改或文件缺失，按任务路径核对，切勿直接覆盖：',
        newer
          .slice(0, 8)
          .map((c) => c.name)
          .join('、'),
      )
    }
    if (latest && /进行中|阻塞|暂停|待验收/.test(latest.split('\n')[0])) {
      console.log('上次任务未关闭，先核对实际进程、工作区与验证结果，再继续。')
    }
  }
}
