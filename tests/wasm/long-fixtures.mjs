import { execFileSync } from 'node:child_process'
import { copyFileSync, constants, statSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'

export function longFixtures(dir) {
  const ff = (...args) =>
    execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-threads', '1', ...args], { cwd: dir })
  const tags = [
    '-metadata',
    'artist=Bench',
    '-metadata',
    'album=Stress',
    '-metadata',
    'title=Noise',
  ]
  // 固定种子的非音乐噪声使无损压缩后仍有足够载荷。
  ff(
    '-f',
    'lavfi',
    '-i',
    'anoisesrc=r=48000:d=240:seed=1729:a=0.32',
    '-ac',
    '2',
    '-c:a',
    'pcm_s24le',
    ...tags,
    'pcm.wav',
  )
  ff('-i', 'pcm.wav', '-c:a', 'flac', '-ch_mode', 'indep', '-compression_level', '3', 'large.flac')
  ff(
    '-i',
    'pcm.wav',
    '-af',
    "volume='if(lt(mod(t,9),3),0,1)':eval=frame",
    '-c:a',
    'libmp3lame',
    '-q:a',
    '2',
    'vbr.mp3',
  )
  ff(
    '-f',
    'lavfi',
    '-i',
    'nullsrc=s=3000x3000,noise=alls=95:allf=u:all_seed=53',
    '-frames:v',
    '1',
    '-q:v',
    '2',
    'art.jpg',
  )
  ff(
    '-i',
    'vbr.mp3',
    '-i',
    'art.jpg',
    '-map',
    '0:a',
    '-map',
    '1:v',
    '-c',
    'copy',
    '-disposition:v',
    'attached_pic',
    '-metadata:s:v',
    'comment=Cover (front)',
    'art.mp3',
  )
  const definitions = { wav: 'pcm.wav', flac: 'large.flac', vbr: 'vbr.mp3', cover: 'art.mp3' }
  const files = {},
    info = {}
  for (const [kind, name] of Object.entries(definitions)) {
    const file = join(dir, name)
    const bytes = statSync(file).size
    const probe = (entries) =>
      JSON.parse(
        execFileSync(
          'ffprobe',
          ['-v', 'error', '-select_streams', 'a:0', '-show_entries', entries, '-of', 'json', file],
          { maxBuffer: 4e6 },
        ),
      )
    const [stream] = probe(
      'stream=duration,bit_rate,sample_rate,bits_per_raw_sample,channels',
    ).streams
    assert.ok(Math.abs(Number(stream.duration) - 240) < 0.1)
    let rates
    if (name.endsWith('.mp3')) {
      const packets = probe('packet=size,duration_time').packets
      rates = [
        ...new Set(
          packets.map((p) => Math.round((Number(p.size) * 8) / Number(p.duration_time) / 1000)),
        ),
      ].sort((a, b) => a - b)
      assert.ok(rates.length >= 3)
    } else assert.ok(bytes > 32 * 2 ** 20 && bytes < 96 * 2 ** 20)
    info[kind] = { bytes, ...stream, rates }
    files[kind] = Array.from({ length: kind === 'vbr' || kind === 'cover' ? 12 : 4 }, (_, i) => {
      const target = join(dir, i + '-' + name)
      copyFileSync(file, target, constants.COPYFILE_FICLONE)
      return target
    })
  }
  const art = readFileSync(join(dir, 'art.jpg'))
  assert.ok(art.length > 2 ** 20)
  info.art = { bytes: art.length, sha: createHash('sha256').update(art).digest('hex') }
  files.mixed = Array.from({ length: 4 }, (_, i) =>
    Object.values(files).map((group) => group[i]),
  ).flat()
  return { files, info }
}
