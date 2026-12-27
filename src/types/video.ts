export interface BilibiliVideo {
  id: string
  cid: string
  page: number
  title: string
  author?: string
  poster: string
  duration: number
  width: number
  height: number
}

export interface BilibiliTrack {
  quality: number
  options: number[]
  width: number
  height: number
}

export type BilibiliLoginStatus = 'waiting' | 'scanned' | 'confirmed' | 'expired'

export type BilibiliAccountAction = 'session' | 'qr' | 'poll' | 'logout'

export interface BilibiliAccountResponse {
  /** 状态查询、退出及其他标签页已登录时的扫码请求均可返回。 */
  loggedIn?: boolean
  status?: BilibiliLoginStatus
  image?: string
  message?: string
}
