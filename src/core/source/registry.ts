import type { MusicSource, SourceId } from './types'

const registry = new Map<SourceId, MusicSource>()

export function registerSource(source: MusicSource): void {
  if (registry.has(source.id)) {
    throw new Error(`音源已注册: ${source.id}`)
  }
  registry.set(source.id, source)
}

export function hasSource(id: SourceId): boolean {
  return registry.has(id)
}

export function getSource(id: SourceId): MusicSource | undefined {
  return registry.get(id)
}

export function listSources(): MusicSource[] {
  return [...registry.values()]
}

export function unregisterSource(id: SourceId): boolean {
  return registry.delete(id)
}

export function clearSources(): void {
  registry.clear()
}
