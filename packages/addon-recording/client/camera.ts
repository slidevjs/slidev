import type { CameraAnchor, CameraConfig } from '@slidev/types'

const CAMERA_ANCHORS = new Set<string>([
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
])
const CAMERA_EDGE_MARGIN = 30
export const CAMERA_MIN_SIZE = 10
// 0.5 + 0.5 / sqrt(2): bottom-right point on a circle's perimeter.
export const CAMERA_RESIZE_HANDLE_RATIO = 0.8536

export interface CameraSize {
  width: number
  height: number
}

export interface CameraScreenRect {
  left: number
  top: number
  width: number
  height: number
}

export interface CameraPlacement {
  x: number
  y: number
  size: number
}

export interface ResolveCameraOptions {
  slide?: CameraConfig | null
  global?: CameraConfig | null
  session?: Partial<CameraPlacement> | null
  stored?: Partial<CameraPlacement> | null
  canvas: CameraSize
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined
}

function normalizeAnchor(value: unknown): CameraAnchor | undefined {
  if (typeof value !== 'string')
    return undefined
  const normalized = value.trim().toLowerCase()
  return CAMERA_ANCHORS.has(normalized)
    ? normalized as CameraAnchor
    : undefined
}

function normalizeCameraConfig(config?: CameraConfig | null) {
  if (!config || typeof config !== 'object')
    return {}
  const size = finite(config.size)
  return {
    x: finite(config.x),
    y: finite(config.y),
    anchor: normalizeAnchor(config.position) ?? normalizeAnchor(config.x),
    size: size == null
      ? undefined
      : Math.max(CAMERA_MIN_SIZE, size),
  }
}

function builtinCameraSize(canvas: CameraSize) {
  return Math.round(Math.min(canvas.height, canvas.width / 8))
}

function anchorPosition(anchor: CameraAnchor, canvas: CameraSize, size: number) {
  return {
    x: anchor.endsWith('right')
      ? canvas.width - size - CAMERA_EDGE_MARGIN
      : CAMERA_EDGE_MARGIN,
    y: anchor.startsWith('bottom')
      ? canvas.height - size - CAMERA_EDGE_MARGIN
      : CAMERA_EDGE_MARGIN,
  }
}

function getScale(rect: CameraScreenRect, canvas: CameraSize) {
  return canvas.width > 0 && rect.width > 0
    ? rect.width / canvas.width
    : 0
}

export function hasCameraConfig(config?: CameraConfig | null): boolean {
  const n = normalizeCameraConfig(config)
  return n.x != null || n.y != null || n.anchor != null || n.size != null
}

/**
 * Pull the bubble back only when its top-left passes the right or bottom edge of the window.
 */
export function clampCameraToWindow(placement: CameraPlacement, windowSize: CameraSize): CameraPlacement {
  let { x, y } = placement
  if (x >= windowSize.width)
    x = windowSize.width - placement.size - CAMERA_EDGE_MARGIN
  if (y >= windowSize.height)
    y = windowSize.height - placement.size - CAMERA_EDGE_MARGIN
  return { x, y, size: placement.size }
}

export function projectCamera(placement: CameraPlacement, rect: CameraScreenRect, canvas: CameraSize): CameraPlacement {
  const scale = getScale(rect, canvas)
  return {
    x: rect.left + placement.x * scale,
    y: rect.top + placement.y * scale,
    size: placement.size * scale,
  }
}

export function unprojectCamera(placement: CameraPlacement, rect: CameraScreenRect, canvas: CameraSize): CameraPlacement {
  const scale = getScale(rect, canvas)
  if (scale === 0)
    return { ...placement }
  return {
    x: (placement.x - rect.left) / scale,
    y: (placement.y - rect.top) / scale,
    size: placement.size / scale,
  }
}

/**
 * Convert legacy screen-pixel `slidev-webcam-pos` / `slidev-webcam-size` localStorage values
 * into slide-canvas coordinates once the slide bounding box is known.
 */
export function migrateLegacyCamera(
  posRaw: string | null,
  sizeRaw: string | null,
  rect: CameraScreenRect,
  canvas: CameraSize,
): Partial<CameraPlacement> | undefined {
  const scale = getScale(rect, canvas)
  if (scale === 0)
    return undefined

  const result: Partial<CameraPlacement> = {}
  if (posRaw) {
    try {
      const parsed = JSON.parse(posRaw)
      const x = finite(parsed?.x)
      const y = finite(parsed?.y)
      if (x != null && y != null) {
        result.x = (x - rect.left) / scale
        result.y = (y - rect.top) / scale
      }
    }
    catch {}
  }

  if (sizeRaw) {
    const parsed = Number(sizeRaw)
    if (Number.isFinite(parsed) && parsed > 0)
      result.size = Math.max(CAMERA_MIN_SIZE, parsed / scale)
  }

  return result.x != null || result.size != null
    ? result
    : undefined
}

export function resolveCamera(options: ResolveCameraOptions): CameraPlacement {
  const slide = normalizeCameraConfig(options.slide)
  const global = normalizeCameraConfig(options.global)
  const session = options.session ?? {}
  const stored = options.stored ?? {}
  const size = finite(session.size)
    ?? slide.size
    ?? global.size
    ?? finite(stored.size)
    ?? builtinCameraSize(options.canvas)
  const slideAnchor = slide.anchor
    ? anchorPosition(slide.anchor, options.canvas, size)
    : undefined
  const globalAnchor = global.anchor
    ? anchorPosition(global.anchor, options.canvas, size)
    : undefined
  const fallback = anchorPosition('bottom-right', options.canvas, size)

  return {
    x: finite(session.x) ?? slide.x ?? slideAnchor?.x ?? global.x ?? globalAnchor?.x ?? finite(stored.x) ?? fallback.x,
    y: finite(session.y) ?? slide.y ?? slideAnchor?.y ?? global.y ?? globalAnchor?.y ?? finite(stored.y) ?? fallback.y,
    size,
  }
}

export function sameCameraPlacement(
  first?: Partial<CameraPlacement> | null,
  second?: Partial<CameraPlacement> | null,
  epsilon = 0.5,
): boolean {
  if (!first || !second)
    return false
  if (first.x == null || first.y == null || first.size == null)
    return false
  if (second.x == null || second.y == null || second.size == null)
    return false
  return Math.abs(first.x - second.x) <= epsilon
    && Math.abs(first.y - second.y) <= epsilon
    && Math.abs(first.size - second.size) <= epsilon
}

export function clampCameraToCanvas(placement: CameraPlacement, canvas: CameraSize): CameraPlacement {
  const maxSize = Math.max(CAMERA_MIN_SIZE, Math.max(canvas.width, canvas.height))
  const size = Math.min(maxSize, Math.max(CAMERA_MIN_SIZE, finite(placement.size) ?? CAMERA_MIN_SIZE))
  const maxX = Math.max(0, canvas.width - size)
  const maxY = Math.max(0, canvas.height - size)
  const x = Math.min(Math.max(finite(placement.x) ?? 0, -size * 0.5), maxX + size * 0.5)
  const y = Math.min(Math.max(finite(placement.y) ?? 0, -size * 0.5), maxY + size * 0.5)
  return { x, y, size }
}

export function getResizeHandlePosition(diameter: number, handleSize = 14) {
  const offset = diameter * CAMERA_RESIZE_HANDLE_RATIO - handleSize / 2
  return {
    top: offset,
    left: offset,
  }
}

export function resolveSyncedCameraPlacement(
  remote: { placement?: Partial<CameraPlacement> | null, slideNo?: number } | null | undefined,
  local: CameraPlacement,
  currentSlideNo: number,
): CameraPlacement | undefined {
  if (!remote?.placement)
    return undefined
  if (remote.slideNo != null && remote.slideNo !== currentSlideNo)
    return undefined
  const x = finite(remote.placement.x)
  const y = finite(remote.placement.y)
  const size = finite(remote.placement.size)
  if (x == null || y == null || size == null)
    return undefined
  const next: CameraPlacement = {
    x,
    y,
    size: Math.max(CAMERA_MIN_SIZE, size),
  }
  return sameCameraPlacement(next, local)
    ? undefined
    : next
}
