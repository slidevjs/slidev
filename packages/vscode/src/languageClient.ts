import type { ServerOptions } from '@volar/vscode/node'
import { createLabsInfo } from '@volar/vscode'
import { LanguageClient, TransportKind } from '@volar/vscode/node'
import { computed, extensionContext, watch } from 'reactive-vscode'
import { Uri, window } from 'vscode'
import * as serverProtocol from '../language-server/protocol'
import { activeProject, projects } from './projects'
import { logger } from './views/logger'

export function useLanguageClient() {
  const serverModule = Uri.joinPath(extensionContext.value!.extensionUri, 'dist', 'language-server.cjs')
  const runOptions = { execArgv: <string[]>[] }
  const debugOptions = {
    execArgv: ['--nolazy', `--inspect=${6009}`],
  }
  const serverOptions: ServerOptions = {
    run: {
      module: serverModule.fsPath,
      transport: TransportKind.ipc,
      options: runOptions,
    },
    debug: {
      module: serverModule.fsPath,
      transport: TransportKind.ipc,
      options: debugOptions,
    },
  }

  const snippetProjectRoots = computed(() => {
    const roots: Record<string, string> = {}
    for (const project of projects.values()) {
      for (const file of Object.keys(project.data.markdownFiles))
        roots[file] ??= project.userRoot
    }

    // A shared source follows the active deck. Entry files use their own root.
    if (activeProject.value) {
      for (const file of Object.keys(activeProject.value.data.markdownFiles))
        roots[file] = activeProject.value.userRoot
    }
    for (const project of projects.values())
      roots[project.entry] = project.userRoot
    return roots
  })

  logger.info('Starting Slidev language server...')
  const client = new LanguageClient(
    'slidev-language-server',
    'Slidev Language Server',
    serverOptions,
    { documentSelector: [] },
  )

  let restartPromise = Promise.resolve()
  function restartServer() {
    const run = async () => {
      if (client.isRunning())
        await client.stop()
      const roots = snippetProjectRoots.value
      const files = Object.keys(roots).sort()
      if (!files.length)
        return
      client.clientOptions.documentSelector = files.map(pattern => ({ language: 'markdown', pattern }))
      client.clientOptions.initializationOptions = { snippetProjectRoots: roots }
      await client.start()
      if (snippetProjectRoots.value !== roots && client.isRunning())
        await client.sendNotification(serverProtocol.UPDATE_PROJECT_ROOTS_NOTIFICATION, snippetProjectRoots.value)
    }
    restartPromise = restartPromise.then(run, run)
    return restartPromise
  }

  let started = false
  let lastFiles = ''
  watch(
    () => JSON.stringify(snippetProjectRoots.value),
    () => {
      const roots = snippetProjectRoots.value
      const files = Object.keys(roots).sort()
      const filesKey = files.join('\n')
      if (filesKey !== lastFiles) {
        lastFiles = filesKey
        const promise = restartServer()
        if (started)
          window.setStatusBarMessage('Restarting Slidev language server...', promise)
        started = true
      }
      else if (client.isRunning()) {
        void client.sendNotification(serverProtocol.UPDATE_PROJECT_ROOTS_NOTIFICATION, roots).catch(() => {})
      }
    },
    { immediate: true },
  )

  const labsInfo = createLabsInfo(serverProtocol)
  labsInfo.addLanguageClient(client)
  return labsInfo.extensionExports
}
