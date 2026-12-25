import type { PickedFileHandle } from '@/types/fs'
import { createOrigins } from './origins'

const files = createOrigins<PickedFileHandle>()
export const rememberStandalone = files.remember
export const getStandaloneFiles = files.handles
export const getFileKeys = files.keys
export const filePrefix = files.prefix
export const restoreStandaloneFiles = files.restore
