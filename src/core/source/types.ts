export type SourceId = string

export type AudioFormat = 'wav' | 'mp3' | 'flac' | (string & {})

export interface Track {
  id: string
  sourceId: SourceId
  nativeId: string
  title: string
  artist: string
  album: string
  duration: number
  format: AudioFormat
  coverUrl?: string
  fileSize?: number
  /** 音源私有字段（如酷狗的 albumAudioId），不参与展示 */
  meta?: Record<string, string | number | undefined>
}

export interface Artist {
  id: string
  name: string
  avatar?: string
  audioCount?: number
  albumCount?: number
}

export interface SourceCapabilities {
  search: boolean
  stream: boolean
  cover: boolean
  persistent: boolean
}

export interface StreamHandle {
  url: string
  mimeType: string
  revoke?: () => void
}

export interface StorageService {
  get<T>(key: string): Promise<T | undefined>
  set<T>(key: string, value: T): Promise<void>
  remove(key: string): Promise<void>
}

export interface Logger {
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}

export interface SourceContext {
  storage: StorageService
  logger: Logger
}

export interface MusicSource {
  readonly id: SourceId
  readonly name: string
  readonly capabilities: SourceCapabilities

  init(ctx: SourceContext): Promise<void>
  list(): Promise<Track[]>
  getTrack(id: string): Promise<Track | undefined>
  getStream(track: Track, signal?: AbortSignal): Promise<StreamHandle>
  search?(query: string): Promise<Track[]>
  searchPage?(query: string, page?: number): Promise<{ tracks: Track[]; total: number }>
  searchArtists?(query: string): Promise<Artist[]>
  getArtistSongs?(artistId: string): Promise<Track[]>
  getLyrics?(track: Track): Promise<string | null>
  refresh?(): Promise<void>
  dispose?(): Promise<void>
}

export interface SourceFactory {
  id: SourceId
  name: string
  create(ctx: SourceContext): Promise<MusicSource>
}
