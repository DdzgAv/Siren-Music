import type { Track } from '@/core/source/types'
import type { ParsedMetadata } from '@/services/metadata'

export function audioSpecs({ sampleRate, bitsPerSample, bitrate }: ParsedMetadata) {
  return { sampleRate, bitsPerSample, bitrate }
}

export function qualityLabel(track: Track) {
  const { sampleRate, bitsPerSample, bitrate } = track.meta ?? {}
  const parts = []
  if (typeof sampleRate === 'number' && sampleRate > 0) parts.push(sampleRate / 1000 + ' kHz')
  if (typeof bitsPerSample === 'number' && bitsPerSample > 0) parts.push(bitsPerSample + ' bit')
  if (typeof bitrate === 'number' && bitrate > 0) parts.push(Math.round(bitrate / 1000) + ' kbps')
  return parts.join(' / ')
}
