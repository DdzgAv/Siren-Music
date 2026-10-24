/**
 * File System Access API 的最小类型定义。
 * 浏览器（Chrome/Edge）支持，Safari/Firefox 不支持目录句柄。
 */

export interface PickedFileHandle {
  kind: 'file'
  name: string
  getFile(): Promise<File>
}

export interface PickedDirectoryHandle {
  kind: 'directory'
  name: string
  values(): AsyncIterableIterator<PickedDirectoryHandle | PickedFileHandle>
}

export type PickedEntry = PickedDirectoryHandle | PickedFileHandle

export type DirectoryPicker = (options?: {
  mode?: 'read' | 'readwrite'
}) => Promise<PickedDirectoryHandle>
