export interface VideoSegment {
  /** 歌曲时间轴起点（秒） */
  start: number
  /** 歌曲时间轴终点（秒） */
  end: number
  /** 视频文件内的起点（秒） */
  videoStart: number
}

export interface VideoResolution {
  active: boolean
  videoTime: number
}

export function activeSegment(segments: VideoSegment[], audioTime: number) {
  // 绑定按起点升序保存，重叠位置优先采用刚进入的片段。
  for (let i = segments.length - 1; i >= 0; i--) {
    const segment = segments[i]
    if (audioTime >= segment.start && audioTime < segment.end) return segment
  }
}

/**
 * 以音频为主时钟，把歌曲时间映射到视频时间。
 * 不在任何片段内时 active=false。
 */
export function resolveVideoTime(segments: VideoSegment[], audioTime: number): VideoResolution {
  const segment = activeSegment(segments, audioTime)
  if (!segment) return { active: false, videoTime: 0 }
  return { active: true, videoTime: segment.videoStart + (audioTime - segment.start) }
}

/**
 * 漂移超过阈值才硬校正，避免频繁 seek 造成卡顿。
 */
export function needsCorrection(current: number, target: number, threshold = 0.15): boolean {
  return Math.abs(current - target) > threshold
}
