import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const storage = new Map<string, any>()
const fixWebmDurationMock = vi.fn(async (blob: Blob) => new Blob(['fixed'], { type: blob.type }))

vi.mock('@fix-webm-duration/fix', () => ({
  fixWebmDuration: fixWebmDurationMock,
}))

vi.mock('../client/state', () => ({
  currentCamera: ref('default'),
  currentMic: ref('default'),
}))

vi.mock('@vueuse/core', () => ({
  useDevicesList: () => ({
    devices: ref([]),
    videoInputs: ref([]),
    audioInputs: ref([]),
    ensurePermissions: vi.fn(),
  }),
  useEventListener: vi.fn(),
  useLocalStorage: (key: string, defaultValue: any) => ref(storage.get(key) ?? defaultValue),
}))

async function loadRecordingModule(supported?: string[]) {
  vi.resetModules()
  if (supported === undefined) {
    vi.stubGlobal('MediaRecorder', undefined)
  }
  else {
    vi.stubGlobal('MediaRecorder', {
      isTypeSupported: (mime: string) => supported.includes(mime),
    })
  }
  return await import('../client/recording')
}

describe('recording MIME selection and MP4 compatibility', () => {
  beforeEach(() => {
    storage.clear()
    fixWebmDurationMock.mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('deduplicates supported MIME types by extension, preferring the first supported MP4 codec', async () => {
    const mod = await loadRecordingModule([
      'video/webm',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4;codecs=avc1',
      'video/mp4',
      'video/x-matroska;codecs=avc1',
    ])

    expect(mod.supportedMimeTypes).toEqual([
      'video/webm',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/x-matroska;codecs=avc1',
    ])
    expect(mod.supportedMimeTypes.map(m => mod.mimeExtMap[m])).toEqual(['webm', 'mp4', 'mkv'])
  })

  it('falls back through native MP4 MIME candidates in priority order', async () => {
    const avcOnly = await loadRecordingModule(['video/mp4;codecs=avc1', 'video/mp4'])
    expect(avcOnly.supportedMimeTypes).toEqual(['video/mp4;codecs=avc1'])

    const plainMp4 = await loadRecordingModule(['video/webm', 'video/mp4'])
    expect(plainMp4.supportedMimeTypes).toEqual(['video/webm', 'video/mp4'])
  })

  it('does not offer MP4 when the browser only supports WebM H.264', async () => {
    const mod = await loadRecordingModule(['video/webm', 'video/webm;codecs=h264'])

    expect(mod.supportedMimeTypes).toEqual(['video/webm'])
    expect(mod.mimeExtMap['video/webm;codecs=h264']).toBeUndefined()
  })

  it('returns an empty list when MediaRecorder is unavailable', async () => {
    const mod = await loadRecordingModule(undefined)

    expect(mod.supportedMimeTypes).toEqual([])
    expect(mod.mimeType.value).toBe('video/webm')
  })

  it('falls back to the first supported MIME type when stored localStorage value is stale or unsupported', async () => {
    storage.set('slidev-record-mimetype', 'video/webm;codecs=h264')
    const chromeMod = await loadRecordingModule([
      'video/webm',
      'video/mp4;codecs=avc1,mp4a.40.2',
    ])
    expect(chromeMod.mimeType.value).toBe('video/webm')

    storage.set('slidev-record-mimetype', 'video/webm')
    const safariMod = await loadRecordingModule(['video/mp4;codecs=avc1'])
    expect(safariMod.mimeType.value).toBe('video/mp4;codecs=avc1')
  })

  it('preserves a valid stored native MP4 MIME type', async () => {
    storage.set('slidev-record-mimetype', 'video/mp4;codecs=avc1,mp4a.40.2')
    const mod = await loadRecordingModule([
      'video/webm',
      'video/mp4;codecs=avc1,mp4a.40.2',
    ])

    expect(mod.mimeType.value).toBe('video/mp4;codecs=avc1,mp4a.40.2')
  })

  it('produces filename extensions matching the actual container', async () => {
    const mod = await loadRecordingModule(['video/webm', 'video/mp4'])

    expect(mod.getFilename('screen', 'video/mp4;codecs=avc1,mp4a.40.2')).toMatch(/^screen-\d{4}-\d{4}\.mp4$/)
    expect(mod.getFilename('screen', 'video/mp4;codecs=avc1')).toMatch(/\.mp4$/)
    expect(mod.getFilename('screen', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2')).toMatch(/\.mp4$/)
    expect(mod.getFilename('screen', 'video/mp4')).toMatch(/\.mp4$/)
    expect(mod.getFilename('screen', 'video/webm')).toMatch(/\.webm$/)
    expect(mod.getFilename('screen', 'video/webm;codecs=h264')).toMatch(/\.webm$/)
    expect(mod.getFilename('screen', 'video/x-matroska;codecs=avc1')).toMatch(/\.mkv$/)
    expect(mod.getFilename('screen')).toMatch(/\.webm$/)
  })

  describe('downloadBlob', () => {
    let createObjectURLSpy: ReturnType<typeof vi.spyOn>
    let revokeObjectURLSpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      const anchor = {
        setAttribute: vi.fn(),
        click: vi.fn(),
      }
      vi.stubGlobal('document', {
        createElement: vi.fn(() => anchor),
        body: {
          appendChild: vi.fn(),
          removeChild: vi.fn(),
        },
      })
      createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
      revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    })

    it('fixes duration for WebM blobs', async () => {
      const mod = await loadRecordingModule(['video/webm'])
      const webmBlob = new Blob(['webm-data'], { type: 'video/webm;codecs=vp8' })

      await mod.downloadBlob(webmBlob, 5000, 'screen.webm', 'video/webm')

      expect(fixWebmDurationMock).toHaveBeenCalledTimes(1)
      expect(fixWebmDurationMock).toHaveBeenCalledWith(webmBlob, 5000, { logger: false })
      const fixedBlob = await fixWebmDurationMock.mock.results[0].value
      expect(createObjectURLSpy).toHaveBeenCalledWith(fixedBlob)
      expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:test')
    })

    it('falls back to mime parameter when WebM blob type is empty', async () => {
      const mod = await loadRecordingModule(['video/webm'])
      const blob = new Blob(['webm-data'])

      await mod.downloadBlob(blob, 3000, 'screen.webm', 'video/webm')

      expect(fixWebmDurationMock).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['video/mp4;codecs=avc1,mp4a.40.2', 'screen.mp4'],
      ['video/mp4', 'screen.mp4'],
      ['video/x-matroska;codecs=avc1', 'screen.mkv'],
    ])('skips fixWebmDuration for %s blobs', async (mime, filename) => {
      const mod = await loadRecordingModule([mime])
      const blob = new Blob(['video-data'], { type: mime })

      await mod.downloadBlob(blob, 5000, filename, mime)

      expect(fixWebmDurationMock).not.toHaveBeenCalled()
      expect(createObjectURLSpy).toHaveBeenCalledWith(blob)
      expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:test')
    })
  })
})
