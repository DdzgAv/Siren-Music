export interface Crop {
  x: number
  y: number
  zoom: number
}

export function cropBounds(width: number, height: number, crop: Crop) {
  const zoom = Math.max(1, Math.min(5, crop.zoom))
  const size = Math.min(width, height) / zoom
  const half = size / 2
  return {
    x: Math.max(half, Math.min(width - half, crop.x)),
    y: Math.max(half, Math.min(height - half, crop.y)),
    zoom,
    size,
  }
}
