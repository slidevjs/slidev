import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const launchError = new Error('stop at browser launch')
const launchChromium = vi.fn().mockRejectedValue(launchError)
const launchCore = vi.fn().mockRejectedValue(launchError)
const resolvePackage = vi.fn(() => {
  throw new Error('package not installed in project or workspace')
})
const executablePath = '/custom/browser'
let root: string

beforeEach(async () => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.doMock('mlly', () => ({ resolve: resolvePackage }))
  vi.doMock('resolve-global', () => ({
    resolveGlobal: () => {
      throw new Error('package not installed globally')
    },
  }))
  vi.doMock('playwright-core', () => ({
    chromium: { launch: launchCore },
  }))
  root = await fs.mkdtemp(join(tmpdir(), 'slidev-export-playwright-'))
})

afterEach(async () => {
  vi.doUnmock('mlly')
  vi.doUnmock('resolve-global')
  vi.doUnmock('playwright-chromium')
  vi.doUnmock('playwright-core')
  await fs.rm(root, { recursive: true, force: true })
})

async function runExport(browser?: string) {
  const { exportSlides } = await import('./index')
  return exportSlides({
    total: 1,
    slides: [],
    format: 'png',
    output: join(root, 'slides'),
    executablePath: browser,
    waitUntil: undefined,
  })
}

function mockMissingChromiumPackage() {
  vi.doMock('playwright-chromium', () => {
    throw new Error('playwright-chromium is not installed')
  })
}

function mockChromiumPackage() {
  vi.doMock('playwright-chromium', () => ({
    chromium: { launch: launchChromium },
  }))
}

describe('export Playwright client selection', () => {
  it('uses playwright-chromium without a custom executable', async () => {
    mockChromiumPackage()

    await expect(runExport()).rejects.toBe(launchError)
    expect(launchChromium).toHaveBeenCalledWith({ executablePath: undefined })
    expect(launchCore).not.toHaveBeenCalled()
  })

  it('prefers playwright-chromium when both clients are available', async () => {
    mockChromiumPackage()

    await expect(runExport(executablePath)).rejects.toBe(launchError)
    expect(launchChromium).toHaveBeenCalledWith({ executablePath })
    expect(launchCore).not.toHaveBeenCalled()
  })

  it('falls back to playwright-core for a custom executable', async () => {
    mockMissingChromiumPackage()

    await expect(runExport(executablePath)).rejects.toBe(launchError)
    expect(launchCore).toHaveBeenCalledWith({ executablePath })
  })

  it('does not use playwright-core alone for the default browser', async () => {
    mockMissingChromiumPackage()

    await expect(runExport()).rejects.toThrow('please install it via `npm i -D playwright-chromium`')
    expect(launchCore).not.toHaveBeenCalled()
    expect(resolvePackage).not.toHaveBeenCalledWith('playwright-core', expect.anything())
  })

  it('preserves the install error when neither client is available for a custom executable', async () => {
    mockMissingChromiumPackage()
    vi.doMock('playwright-core', () => {
      throw new Error('playwright-core is not installed')
    })

    await expect(runExport(executablePath)).rejects.toThrow('please install it via `npm i -D playwright-chromium`')
  })
})
