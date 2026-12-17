import { expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { activeEntry, scannedProjects, useProjects } from './projects'

const { active, previous } = vi.hoisted(() => ({
  active: {
    uri: { fsPath: '/second/notes.md' },
  },
  previous: vi.fn(),
}))

vi.mock('vscode', () => ({
  Uri: {
    file: (fsPath: string) => ({ fsPath }),
  },
  window: {
    activeTextEditor: { document: active },
  },
  workspace: {
    findFiles: async () => [
      { fsPath: '/first/slides.md' },
      { fsPath: '/second/slides.md' },
    ],
    getWorkspaceFolder: ({ fsPath }: { fsPath: string }) => ({
      index: fsPath.startsWith('/second/')
        ? 1
        : 0,
    }),
    onDidChangeTextDocument: vi.fn(),
    onDidCloseTextDocument: vi.fn(),
  },
}))
vi.mock('reactive-vscode', async () => ({
  ...await import('vue'),
  extensionContext: {
    value: {
      workspaceState: {
        get: previous,
        update: vi.fn(),
      },
    },
  },
  useFileSystemWatcher: vi.fn(),
  useVscodeContext: vi.fn(),
  useDisposable: vi.fn(),
}))
vi.mock('@slidev/parser/fs', () => ({
  load: async () => ({}),
}))
vi.mock('node:fs', () => ({
  existsSync: () => true,
}))
vi.mock('./configs', () => ({
  config: {
    include: ['**/slides.md'],
  },
}))
vi.mock('./composables/useServerDetector', () => ({
  useServerDetector: () => ({
    getDetected: vi.fn(),
  }),
}))
vi.mock('./views/logger', () => ({ logger: {} }))

it.each([
  [null, '/second/slides.md'],
  ['/removed/slides.md', '/second/slides.md'],
  ['/second/slides.md', '/second/slides.md'],
  ['/first/slides.md', '/first/slides.md'],
])('selects a project after discovering both folders (previous: %s)', async (saved, expected) => {
  previous.mockReturnValue(saved)
  const scope = effectScope()
  try {
    scope.run(useProjects)
    await vi.waitFor(() => expect(scannedProjects.value).toBe(true))
    await nextTick()
    expect(activeEntry.value).toBe(expected)
  }
  finally {
    scope.stop()
    activeEntry.value = null
    scannedProjects.value = false
  }
})
