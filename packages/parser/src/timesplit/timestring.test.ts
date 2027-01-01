import { describe, expect, it } from 'vitest'
import { parseTimeString } from './timestring'

describe('parseTimeString', () => {
  it('should parse timestamp into seconds', () => {
    expect(parseTimeString('10:50.1')).toEqual({ seconds: 650.1, relative: false })
    expect(parseTimeString('10s')).toEqual({ seconds: 10, relative: false })
    expect(parseTimeString('5m')).toEqual({ seconds: 300, relative: false })
    expect(parseTimeString('3min')).toEqual({ seconds: 180, relative: false })
    expect(parseTimeString('3mins 5secs')).toEqual({ seconds: 185, relative: false })
    expect(parseTimeString('10.5m3s')).toEqual({ seconds: 633, relative: false })
    expect(parseTimeString('+10s')).toEqual({ seconds: 10, relative: true })
    expect(parseTimeString('1h10m30s')).toEqual({ seconds: 4230, relative: false })
    expect(parseTimeString('1h4s')).toEqual({ seconds: 3604, relative: false })
    expect(parseTimeString('1:1:1')).toEqual({ seconds: 3661, relative: false })
    expect(parseTimeString('0.5years')).toEqual({ seconds: 15778476, relative: false })
  })

  it('should accept full words for minutes and seconds', () => {
    expect(parseTimeString('30minute')).toEqual({ seconds: 1800, relative: false })
    expect(parseTimeString('30minutes')).toEqual({ seconds: 1800, relative: false })
    expect(parseTimeString('45second')).toEqual({ seconds: 45, relative: false })
    expect(parseTimeString('45seconds')).toEqual({ seconds: 45, relative: false })
  })

  it('should accept spaces between a number and its unit', () => {
    expect(parseTimeString('30 min')).toEqual({ seconds: 1800, relative: false })
    expect(parseTimeString('30  min')).toEqual({ seconds: 1800, relative: false })
    expect(parseTimeString('30 minutes')).toEqual({ seconds: 1800, relative: false })
    expect(parseTimeString('1 hour')).toEqual({ seconds: 3600, relative: false })
  })

  it('should combine spaced parts and keep them relative', () => {
    expect(parseTimeString('1 hour 30 minutes')).toEqual({ seconds: 5400, relative: false })
    expect(parseTimeString('+3 minutes')).toEqual({ seconds: 180, relative: true })
  })

  it('should throw an error for invalid timestamp', () => {
    expect(() => parseTimeString('10x')).toThrow('Invalid timestamp unit: x')
    expect(() => parseTimeString('10h:10m:10s')).toThrow('Invalid timestamp format')
    expect(() => parseTimeString('hello 1s world')).toThrow('Unknown timestamp remaining: hello  world')
    // A unit-less value that isn't a number used to fall through to `Number()`
    // and yield NaN, which then spread silently into the timer and timesplits.
    expect(() => parseTimeString('30,5')).toThrow('Invalid timestamp format')
    expect(() => parseTimeString('1 30')).toThrow('Invalid timestamp format')
    expect(() => parseTimeString('1.2.3')).toThrow('Invalid timestamp format')
  })
})
