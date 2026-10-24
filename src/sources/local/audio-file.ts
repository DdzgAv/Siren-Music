const AUDIO_EXTENSIONS = new Set(['wav', 'mp3', 'flac'])

export function getExtension(name: string): string {
  const index = name.lastIndexOf('.')
  return index === -1 ? '' : name.slice(index + 1).toLowerCase()
}

export function stripExtension(name: string): string {
  const index = name.lastIndexOf('.')
  return index === -1 ? name : name.slice(0, index)
}

export function isSupportedAudio(name: string): boolean {
  return AUDIO_EXTENSIONS.has(getExtension(name))
}

export function buildTrackId(path: string): string {
  return `local:${path}`
}

