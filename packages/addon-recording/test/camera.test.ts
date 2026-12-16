import { describe, expect, it } from 'vitest'
import {
  clampCameraToWindow,
  hasCameraConfig,
  migrateLegacyCamera,
  projectCamera,
  resolveCamera,
  unprojectCamera,
} from '../client/camera'

const canvas = { width: 980, height: 551 }

describe('resolveCamera', () => {
  it('falls back to the built-in bottom-right corner of the slide', () => {
    expect(resolveCamera({ canvas })).toEqual({ x: 827, y: 398, size: 123 })
  })

  it('uses the saved slide position when the deck has no camera config', () => {
    expect(resolveCamera({
      canvas,
      stored: { x: 12, y: 24, size: 100 },
    })).toEqual({ x: 12, y: 24, size: 100 })
  })

  it('applies a global anchor and size ahead of the saved position', () => {
    expect(resolveCamera({
      canvas,
      global: { position: 'bottom-left', size: 160 },
      stored: { x: 12, y: 24, size: 100 },
    })).toEqual({ x: 30, y: 361, size: 160 })
  })

  it('accepts numeric coordinates and a named anchor in x', () => {
    expect(resolveCamera({
      canvas,
      global: { x: 40, y: 50, size: 200 },
    })).toEqual({ x: 40, y: 50, size: 200 })

    expect(resolveCamera({
      canvas,
      global: { x: 'top-right', size: 180 },
    })).toEqual({ x: 770, y: 30, size: 180 })
  })

  it('lets a slide override individual fields', () => {
    expect(resolveCamera({
      canvas,
      global: { position: 'top-left', size: 200 },
      slide: { position: 'bottom-left' },
    })).toEqual({ x: 30, y: 321, size: 200 })

    expect(resolveCamera({
      canvas,
      global: { x: 40, y: 50, size: 200 },
      slide: { size: 120 },
    })).toEqual({ x: 40, y: 50, size: 120 })

    expect(resolveCamera({
      canvas,
      global: { position: 'top-right', size: 200 },
      slide: { y: 80 },
    })).toEqual({ x: 750, y: 80, size: 200 })
  })

  it('prefers a session adjustment over frontmatter', () => {
    expect(resolveCamera({
      canvas,
      global: { position: 'top-left', size: 200 },
      slide: { position: 'bottom-left', size: 160 },
      session: { x: 300, y: 400, size: 90 },
    })).toEqual({ x: 300, y: 400, size: 90 })
  })

  it('ignores unknown anchors and clamps tiny sizes', () => {
    expect(resolveCamera({
      canvas,
      global: { position: 'middle' as 'top-left', size: 4 },
      stored: { x: 8, y: 9 },
    })).toEqual({ x: 8, y: 9, size: 10 })

    expect(resolveCamera({
      canvas,
      slide: { x: 'nope' as 'top-left' },
      stored: { x: 8, y: 9, size: 123 },
    })).toEqual({ x: 8, y: 9, size: 123 })
  })
})

describe('hasCameraConfig', () => {
  it('detects whether any valid camera field is configured', () => {
    expect(hasCameraConfig(undefined)).toBe(false)
    expect(hasCameraConfig(null)).toBe(false)
    expect(hasCameraConfig({})).toBe(false)
    expect(hasCameraConfig({ position: 'middle' as 'top-left' })).toBe(false)
    expect(hasCameraConfig({ size: 160 })).toBe(true)
    expect(hasCameraConfig({ position: 'top-left' })).toBe(true)
  })
})

describe('clampCameraToWindow', () => {
  const windowSize = { width: 1920, height: 1080 }

  it('pulls the bubble back only when its top-left leaves the window', () => {
    expect(clampCameraToWindow({ x: 1920, y: 10, size: 100 }, windowSize)).toEqual({
      x: 1790,
      y: 10,
      size: 100,
    })
    expect(clampCameraToWindow({ x: -40, y: 1200, size: 80 }, windowSize)).toEqual({
      x: -40,
      y: 970,
      size: 80,
    })
  })
})

describe('projectCamera', () => {
  const rect = {
    left: 100,
    top: 50,
    width: 1960,
    height: 1102,
  }

  it('maps canvas pixels through the main slide box and back', () => {
    const placement = { x: 40, y: 40, size: 100 }
    const screen = { x: 180, y: 130, size: 200 }
    expect(projectCamera(placement, rect, canvas)).toEqual(screen)
    expect(unprojectCamera(screen, rect, canvas)).toEqual(placement)
    expect(unprojectCamera({ x: 60, y: 130, size: 200 }, rect, canvas)).toEqual({
      x: -20,
      y: 40,
      size: 100,
    })
  })

  it('leaves a screen placement unchanged when the slide box is empty', () => {
    const screen = { x: 10, y: 20, size: 30 }
    expect(unprojectCamera(screen, { left: 0, top: 0, width: 0, height: 0 }, canvas)).toEqual(screen)
  })
})

describe('migrateLegacyCamera', () => {
  const rect = {
    left: 0,
    top: 0,
    width: 1280,
    height: 720,
  }
  const fullCanvas = { width: 980, height: 551.25 }

  it('unprojects legacy slidev-webcam-pos and slidev-webcam-size into canvas coordinates', () => {
    const migrated = migrateLegacyCamera('{"x":80,"y":100}', '126', rect, fullCanvas)
    expect(migrated).toBeDefined()
    const projected = projectCamera(migrated as { x: number, y: number, size: number }, rect, fullCanvas)
    expect(projected.x).toBeCloseTo(80)
    expect(projected.y).toBeCloseTo(100)
    expect(projected.size).toBeCloseTo(126)
  })

  it('handles partial, missing, or invalid legacy storage safely', () => {
    expect(migrateLegacyCamera(null, null, rect, fullCanvas)).toBeUndefined()
    expect(migrateLegacyCamera('{bad', 'NaN', rect, fullCanvas)).toBeUndefined()
    expect(migrateLegacyCamera('{"x":80,"y":100}', '126', { left: 0, top: 0, width: 0, height: 0 }, fullCanvas)).toBeUndefined()

    const sizeOnly = migrateLegacyCamera(null, '126', rect, fullCanvas)
    expect(sizeOnly?.x).toBeUndefined()
    expect(sizeOnly?.size).toBeCloseTo(126 / (1280 / 980))

    const posOnly = migrateLegacyCamera('{"x":80,"y":100}', null, rect, fullCanvas)
    expect(posOnly?.size).toBeUndefined()
    expect(posOnly?.x).toBeCloseTo(80 / (1280 / 980))
    expect(posOnly?.y).toBeCloseTo(100 / (1280 / 980))
  })
})
