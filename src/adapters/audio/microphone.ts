export function releaseMicrophone(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop())
}

export function requestMicrophone(
  deviceId: string,
  signal: AbortSignal,
  timeoutMs = 8_000,
): Promise<MediaStream> {
  const devices = navigator.mediaDevices
  if (!devices?.getUserMedia) {
    return Promise.reject(new Error('当前环境无法使用麦克风，请用 HTTPS 或 localhost 打开'))
  }
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = () => {
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
    const cancel = () => {
      finish()
      reject(new DOMException('麦克风请求已取消', 'AbortError'))
    }
    const timer = setTimeout(() => {
      finish()
      reject(new Error('麦克风连接超时，请重试'))
    }, timeoutMs)
    if (signal.aborted) {
      cancel()
      return
    }
    signal.addEventListener('abort', cancel, { once: true })
    const constraints: MediaStreamConstraints = {
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    }
    const onError = (error: unknown) => {
      if (settled) return
      finish()
      reject(error)
    }
    try {
      void devices.getUserMedia(constraints).then((stream) => {
        if (settled) {
          releaseMicrophone(stream)
          return
        }
        finish()
        resolve(stream)
      }, onError)
    } catch (error) {
      onError(error)
    }
  })
}

/** 设备变动和授权都可能触发刷新。只采纳最后一次枚举，避免恢复已拔出的设备。 */
export function observeMicrophones(onChange: (inputs: MediaDeviceInfo[]) => void) {
  const devices = navigator.mediaDevices
  let revision = 0
  async function refresh() {
    if (!devices?.enumerateDevices) return
    const current = ++revision
    try {
      const list = await devices.enumerateDevices()
      if (current !== revision) return
      // 未授权时空 ID 无法用来选择特定设备，默认输入由界面单独提供。
      onChange(
        list.filter(
          (item) => item.kind === 'audioinput' && item.deviceId && item.deviceId !== 'default',
        ),
      )
    } catch {
      // 枚举失败不代表正在使用的设备已经断开。
    }
  }
  devices?.addEventListener?.('devicechange', refresh)
  void refresh()
  return {
    refresh,
    dispose() {
      revision++
      devices?.removeEventListener?.('devicechange', refresh)
    },
  }
}
