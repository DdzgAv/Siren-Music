import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'

// 额外对照保留历史音轨与目录结构，只更换两类带图模板的内嵌图。
export function distinct(dir, samples) {
  const ff = (...args) =>
    execFileSync('ffmpeg', ['-loglevel', 'error', '-nostdin', ...args], { cwd: dir })
  for (const { data, ext } of samples.slice(0, 2))
    writeFileSync(join(dir, 'base.' + ext), Buffer.from(data, 'base64'))
  ff('-f', 'lavfi', '-i', 'testsrc2=size=600x600:rate=25', '-frames:v', '334', '%03d.jpg')
  return Array.from({ length: 334 }, (_, i) => {
    const ext = samples[i % 2].ext
    const name = Math.floor(i / 2) * 6 + (i % 2) + '.' + ext
    ff(
      '-i',
      'base.' + ext,
      '-i',
      String(i + 1).padStart(3, '0') + '.jpg',
      '-map',
      '0:a',
      '-map',
      '1:v',
      '-c',
      'copy',
      '-disposition:v',
      'attached_pic',
      name,
    )
    return join(dir, name)
  })
}

export async function replaceArt() {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('library')
  const files = Array.from(document.querySelector('input').files)
  if (files.length !== 334) throw Error('对照图数量错误')
  for (let i = 0; i < files.length; i += 8)
    await Promise.all(
      files.slice(i, i + 8).map(async (f) => {
        const dir = await root.getDirectoryHandle('group' + Math.floor(parseInt(f.name) / 100))
        const handle = await dir.getFileHandle(f.name)
        const stream = await handle.createWritable()
        await stream.write(f)
        await stream.close()
      }),
    )
}
