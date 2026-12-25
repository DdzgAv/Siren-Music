/**
 * File System Access API 的最小类型定义。
 * 浏览器（Chrome/Edge）支持，Safari/Firefox 不支持目录句柄。
 */

export interface PickedFileHandle {
  kind: 'file'
  name: string
  isSameEntry?(other: PickedEntry): Promise<boolean>
  getFile(): Promise<File>
  queryPermission?(options?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>
  requestPermission?(options?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>
}

export interface PickedDirectoryHandle {
  kind: 'directory'
  name: string
  isSameEntry?(other: PickedEntry): Promise<boolean>
  values(): AsyncIterableIterator<PickedDirectoryHandle | PickedFileHandle>
  /** File System Access API 的权限查询/申请（浏览器实现里存在） */
  queryPermission?(options?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>
  requestPermission?(options?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>
}

export type PickedEntry = PickedDirectoryHandle | PickedFileHandle

export type DirectoryPicker = (options?: {
  mode?: 'read' | 'readwrite'
}) => Promise<PickedDirectoryHandle>
