import type { SlidevProject } from '../projects'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slash } from '@antfu/utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  askAddProjectMock,
  configMock,
  disposeCallbacks,
  projectsMock,
} = vi.hoisted(() => ({
  askAddProjectMock: vi.fn(),
  configMock: {
    host: 'localhost',
    port: 3030,
  },
  disposeCallbacks: [] as (() => void)[],
  projectsMock: new Map<string, SlidevProject>(),
}))

vi.mock('reactive-vscode', () => ({
  computed: <T>(getter: () => T) => ({
    get value() {
      return getter()
    },
  }),
  defineService: <T extends (...args: any[]) => any>(factory: T) => factory,
  onScopeDispose: (cb: () => void) => {
    disposeCallbacks.push(cb)
  },
  reactive: <T>(value: T) => value,
  watch: () => {},
}))

vi.mock('../configs', () => ({
  config: configMock,
}))

vi.mock('../projects', () => ({
  activeProject: { value: undefined },
  askAddProject: askAddProjectMock,
  projects: projectsMock,
  scannedProjects: { value: true },
}))

vi.mock('../views/logger', () => ({
  logger: {
    info: vi.fn(),
  },
}))

const { useServerDetector } = await import('./useServerDetector')

function makeProject(entry: string, port: number | null = null) {
  return {
    entry,
    port: { value: port },
  } as unknown as SlidevProject
}

function slidevHtml(entry: string) {
  return [
    '<!doctype html>',
    '<html><head>',
    '<title>Slidev</title>',
    '<meta property="slidev:version" content="53.3.1">',
    `<meta property="slidev:entry" content="${entry}">`,
    '</head></html>',
  ].join('')
}

function mockFetchHtml(htmlByUrl: Record<string, string>) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const html = htmlByUrl[url]
    if (html === undefined)
      throw new Error(`ECONNREFUSED ${url}`)
    return {
      text: async () => html,
    }
  }))
}

describe('useServerDetector', () => {
  let tempDir: string
  let deckA: string
  let deckB: string

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'slidev-server-detector-'))
    const dirA = join(tempDir, 'deck-a')
    const dirB = join(tempDir, 'deck-b')
    mkdirSync(dirA)
    mkdirSync(dirB)
    deckA = slash(join(dirA, 'slides.md'))
    deckB = slash(join(dirB, 'slides.md'))
    writeFileSync(deckA, '# Deck A\n')
    writeFileSync(deckB, '# Deck B\n')

    configMock.host = 'localhost'
    configMock.port = 3030
    projectsMock.clear()
    askAddProjectMock.mockReset()
  })

  afterEach(() => {
    while (disposeCallbacks.length)
      disposeCallbacks.pop()?.()
    vi.unstubAllGlobals()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('matches a local server by exact entry path and calls askAddProject for existing files', async () => {
    const projectA = makeProject(deckA)
    projectsMock.set(deckA, projectA)
    mockFetchHtml({
      'http://127.0.0.1:3030': slidevHtml(deckA),
    })

    const detector = useServerDetector()
    await expect(detector.redetect(3030)).resolves.toBe(true)

    const detected = detector.getDetected(projectA)
    expect(detected).toMatchObject({
      port: 3030,
      ready: true,
      entry: deckA,
    })
    expect(askAddProjectMock).toHaveBeenCalledWith(
      deckA,
      'A Slidev server is detected running on http://localhost:3030.',
    )
  })

  it('falls back to matching by port for remote hosts', async () => {
    configMock.host = '192.168.1.20'
    const projectA = makeProject(deckA)
    projectsMock.set(deckA, projectA)
    const remoteEntry = slash(join(tempDir, 'remote', 'slides.md'))
    mockFetchHtml({
      'http://192.168.1.20:3030': slidevHtml(remoteEntry),
    })

    const detector = useServerDetector()
    await expect(detector.redetect(3030)).resolves.toBe(true)

    expect(detector.getDetected(projectA)).toMatchObject({
      port: 3030,
      ready: true,
      entry: remoteEntry,
    })
    expect(askAddProjectMock).not.toHaveBeenCalled()
  })

  it('falls back to matching by port on localhost for Docker/container servers with non-existent entry paths', async () => {
    const projectA = makeProject(deckA)
    projectsMock.set(deckA, projectA)
    const containerEntry = slash(join(tempDir, 'nonexistent-container', 'slides.md'))
    mockFetchHtml({
      'http://127.0.0.1:3030': slidevHtml(containerEntry),
    })

    const detector = useServerDetector()
    await expect(detector.redetect(3030)).resolves.toBe(true)

    expect(detector.getDetected(projectA)).toMatchObject({
      port: 3030,
      ready: true,
      entry: containerEntry,
    })
    expect(askAddProjectMock).not.toHaveBeenCalled()

    // Stops matching via localhost fallback once the container server goes offline
    mockFetchHtml({})
    await expect(detector.redetect(3030)).resolves.toBe(false)
    expect(detector.getDetected(projectA)).toBeNull()
  })

  it('skips askAddProject when detected entry path does not exist on host', async () => {
    const containerEntry = slash(join(tempDir, 'slidev', 'slides.md'))
    mockFetchHtml({
      'http://127.0.0.1:3030': slidevHtml(containerEntry),
    })

    const detector = useServerDetector()
    await expect(detector.redetect(3030)).resolves.toBe(true)

    expect(askAddProjectMock).not.toHaveBeenCalled()
  })

  it('does not cross-match two distinct existing local host projects on localhost', async () => {
    const projectA = makeProject(deckA)
    const projectB = makeProject(deckB, 3030)
    projectsMock.set(deckA, projectA)
    projectsMock.set(deckB, projectB)
    mockFetchHtml({
      'http://127.0.0.1:3030': slidevHtml(deckB),
    })

    const detector = useServerDetector()
    await expect(detector.redetect(3030)).resolves.toBe(true)

    expect(detector.getDetected(projectB)).toMatchObject({
      port: 3030,
      ready: true,
      entry: deckB,
    })
    expect(detector.getDetected(projectA)).toBeNull()
  })

  it('does not match an unrelated existing local project outside the workspace on localhost', async () => {
    const projectA = makeProject(deckA)
    projectsMock.set(deckA, projectA)
    // deckB exists on disk, even though it is not registered in `projects`
    mockFetchHtml({
      'http://127.0.0.1:3030': slidevHtml(deckB),
    })

    const detector = useServerDetector()
    await expect(detector.redetect(3030)).resolves.toBe(true)

    expect(detector.getDetected(projectA)).toBeNull()
    expect(askAddProjectMock).toHaveBeenCalledWith(
      deckB,
      'A Slidev server is detected running on http://localhost:3030.',
    )
  })
})
