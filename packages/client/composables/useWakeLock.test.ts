import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { wakeLockEnabled } from '../state'
import { useWakeLock } from './useWakeLock'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  release: vi.fn(),
}))

vi.mock('@vueuse/core', () => ({
  useWakeLock: () => mocks,
}))
vi.mock('../state', async () => {
  const { ref } = await import('vue')
  return {
    wakeLockEnabled: ref(true),
  }
})

describe('useWakeLock', () => {
  const denied = new Error('Wake Lock permission request denied')
  let scope: ReturnType<typeof effectScope>
  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    wakeLockEnabled.value = true
    mocks.request.mockReset().mockRejectedValue(denied)
    mocks.release.mockReset().mockResolvedValue(undefined)
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    scope = effectScope()
  })

  afterEach(() => {
    scope.stop()
    warn.mockRestore()
  })

  it('warns when the browser refuses the request', async () => {
    scope.run(() => useWakeLock())
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.any(String), denied))
  })

  it('requests again when re-enabled after a refusal', async () => {
    scope.run(() => useWakeLock())
    expect(mocks.request).toHaveBeenCalledTimes(1)

    wakeLockEnabled.value = false
    await nextTick()
    expect(mocks.release).toHaveBeenCalledTimes(1)

    wakeLockEnabled.value = true
    await nextTick()
    expect(mocks.request).toHaveBeenCalledTimes(2)
  })
})
