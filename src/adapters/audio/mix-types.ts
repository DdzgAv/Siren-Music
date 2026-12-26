export interface MixLevels {
  voice: number
  backing: number
  reverb: number
  delay: number
}

export interface RecordingStems {
  voice: Blob
  backing: Blob
  levels: MixLevels
}

export interface StemInputs {
  voice: AudioNode
  backing: AudioNode
  levels: () => MixLevels
}
