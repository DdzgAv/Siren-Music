export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'

export type PlayerEvent = 'LOAD' | 'PLAY' | 'PAUSE' | 'ENDED' | 'ERROR' | 'RESET'

const TABLE: Record<PlayerStatus, Partial<Record<PlayerEvent, PlayerStatus>>> = {
  idle: { LOAD: 'loading', RESET: 'idle' },
  loading: { LOAD: 'loading', PLAY: 'playing', PAUSE: 'paused', ERROR: 'error', RESET: 'idle' },
  playing: {
    LOAD: 'loading',
    PLAY: 'playing',
    PAUSE: 'paused',
    ENDED: 'ended',
    ERROR: 'error',
    RESET: 'idle',
  },
  paused: { PLAY: 'playing', LOAD: 'loading', ENDED: 'ended', ERROR: 'error', RESET: 'idle' },
  ended: { PLAY: 'playing', LOAD: 'loading', RESET: 'idle' },
  error: { LOAD: 'loading', PLAY: 'loading', RESET: 'idle' },
}

/**
 * 播放状态机：非法事件保持原状态，避免 UI 出现"跳变"。
 */
export function transition(status: PlayerStatus, event: PlayerEvent): PlayerStatus {
  return TABLE[status][event] ?? status
}
