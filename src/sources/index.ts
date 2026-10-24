import { hasSource, registerSource } from '@/core/source/registry'
import { localSource } from './local'
import { kugouSource } from './http'

/**
 * 注册内置音源。
 * 新增音源时在这里加一行，并在 sources/ 下实现 MusicSource 接口。
 */
export function registerBuiltinSources(): void {
  if (!hasSource(localSource.id)) {
    registerSource(localSource)
  }
  if (!hasSource(kugouSource.id) && import.meta.env.VITE_ENABLE_ONLINE !== 'false') {
    registerSource(kugouSource)
  }
}
