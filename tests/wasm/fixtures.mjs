import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function fixtures() {
  const dir = mkdtempSync(join(tmpdir(), 'm13-audio-'))
  const ff = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-nostdin', ...args])
  try {
    const art = join(dir, 'art.jpg')
    ff('-f', 'lavfi', '-i', 'testsrc2=size=600x600', '-frames:v', '1', art)
    return ['mp3', 'flac', 'wav', 'mp3', 'flac', 'wav'].map((ext, i) => {
      const file = join(dir, i + '.' + ext)
      const cover = i < 2
      ff(
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=44100:cl=stereo',
        ...(cover
          ? [
              '-i',
              art,
              '-map',
              '0:a',
              '-map',
              '1:v',
              '-c:v',
              'copy',
              '-disposition:v',
              'attached_pic',
            ]
          : []),
        '-t',
        '2',
        ...(ext === 'mp3' ? ['-b:a', '192k'] : []),
        ...(i === 5
          ? []
          : [
              '-metadata',
              'title=合成测试' + i,
              '-metadata',
              'album=Benchmark',
              '-metadata',
              'artist=M13',
            ]),
        file,
      )
      return { ext, data: readFileSync(file).toString('base64') }
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
