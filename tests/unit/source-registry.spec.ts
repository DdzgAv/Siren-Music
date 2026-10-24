import { beforeEach, describe, expect, it } from 'vitest'
import type { MusicSource } from '@/core/source/types'
import {
  clearSources,
  getSource,
  hasSource,
  listSources,
  registerSource,
  unregisterSource,
} from '@/core/source/registry'

function createSource(id: string): MusicSource {
  return {
    id,
    name: id,
    capabilities: { search: false, stream: true, cover: false, persistent: false },
    async init() {},
    async list() {
      return []
    },
    async getTrack() {
      return undefined
    },
    async getStream() {
      return { url: 'blob:test', mimeType: 'audio/mpeg' }
    },
  }
}

describe('source registry', () => {
  beforeEach(() => clearSources())

  it('registers and lists sources', () => {
    registerSource(createSource('local'))
    expect(hasSource('local')).toBe(true)
    expect(getSource('local')?.name).toBe('local')
    expect(listSources()).toHaveLength(1)
  })

  it('rejects duplicate ids', () => {
    registerSource(createSource('local'))
    expect(() => registerSource(createSource('local'))).toThrow(/已注册/)
  })

  it('unregisters sources', () => {
    registerSource(createSource('local'))
    expect(unregisterSource('local')).toBe(true)
    expect(hasSource('local')).toBe(false)
  })
})
