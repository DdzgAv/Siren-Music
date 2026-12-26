// 零音量要连同混响尾音一起立即静音。其他变动平滑过渡，避免拉动时产生爆音。
export function setGain(param: AudioParam, value: number, now: number) {
  param.cancelScheduledValues(now)
  if (value === 0) param.setValueAtTime(0, now)
  else param.setTargetAtTime(value, now, 0.03)
}
