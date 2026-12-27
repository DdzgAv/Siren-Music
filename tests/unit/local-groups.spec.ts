import { describe, expect, it } from 'vitest'
import type { Track } from '@/core/source/types'
import { localGroups, visibleGroups } from '@/utils/localGroups'
import { qualityLabel } from '@/sources/local/quality'

function track(prefix: string, nativeId: string): Track {
  return {
    sourceId: 'local',
    id: 'local:' + prefix + nativeId,
    nativeId,
    title: nativeId,
    artist: '歌手',
    album: '专辑',
    duration: 5,
    format: 'flac',
  }
}

const roots = new Map([
  ['/a/', '音乐'],
  ['/b/', '音乐'],
])
const a = track('/a/', '合集/春/01.flac')
const b = track('/b/', '合集/春/01.flac')
const c = track('/a/', '合集/02.flac')

describe('本地管理分组', () => {
  it('同名根目录隔离，父目录按曲库顺序包含子目录', () => {
    const { top, groups } = localGroups([a, b, c], 'folder', roots)
    expect([...top.values()].map((g) => g.name)).toEqual(['音乐', '音乐 (2)'])
    expect(groups.get('/a/合集/')?.tracks).toEqual([a, c])
    expect(groups.get('/b/合集/春/')?.tracks).toEqual([b])
    const rows = visibleGroups(top, new Set(['/a/合集/', '/b/']))
    expect(rows.map((r) => [r.group.name, r.depth])).toEqual([
      ['音乐', 0],
      ['合集', 1],
      ['春', 2],
      ['音乐 (2)', 0],
    ])
  })
  it('单文件、旧快照与已登记的根目录可同时显示', () => {
    const file = track('/f/', 'song.flac')
    const legacy = track('', '收藏/01.flac')
    const { top } = localGroups([file, legacy, a], 'folder', roots)
    expect([...top.values()].map((g) => g.name)).toEqual(['单独导入', '旧曲库', '音乐'])
  })
  it('专辑和歌手可跨目录聚合，空标签保留', () => {
    const songs = [a, b, { ...c, artist: '' }]
    expect(localGroups(songs, 'album', roots).top.get('album:专辑')?.tracks).toEqual(songs)
    const artists = localGroups(songs, 'artist', roots).top
    expect(artists.get('artist:歌手')?.tracks).toEqual([a, b])
    expect(artists.get('artist:未知艺术家')?.tracks).toEqual([songs[2]])
  })
  it('只显示已解析的音质参数', () => {
    expect(qualityLabel(a)).toBe('')
    expect(qualityLabel({ ...b, meta: { sampleRate: 44100, bitrate: 319900 } })).toBe(
      '44.1 kHz / 320 kbps',
    )
  })
})
