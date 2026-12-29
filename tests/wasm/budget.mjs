// 预算针对正在读取和解析的输入字节，进程总内存另由系统采样。
export function byteBudget(capacity) {
  let used = 0
  const queue = []
  function drain() {
    while (queue.length && used + queue[0].size <= capacity) {
      const { size, resolve } = queue.shift()
      used += size
      let released = false
      resolve({
        reserved: used,
        release() {
          if (released) return
          released = true
          used -= size
          drain()
        },
      })
    }
  }
  return {
    acquire(size) {
      if (!Number.isSafeInteger(size) || size < 0 || size > capacity)
        throw RangeError('超出字节预算')
      return new Promise((resolve) => {
        queue.push({ size, resolve })
        drain()
      })
    },
    get used() {
      return used
    },
  }
}
export const RANGE_MAX = 32 * 16384
