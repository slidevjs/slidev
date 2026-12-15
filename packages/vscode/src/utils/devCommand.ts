import process from 'node:process'
import { basename } from 'pathe'

export interface FormatDevCommandOptions {
  command: string
  entry: string
  port: number
  remote?: boolean
  shell?: string
  platform?: NodeJS.Platform
}

const SINGLE_QUOTED_ARGS_RE = /'([^']*\$\{args\}[^']*)'/g

type ShellKind = 'cmd' | 'powershell' | 'fish' | 'posix'

function detectShellKind(shell: string, platform: NodeJS.Platform): ShellKind {
  const name = basename(shell.replaceAll('\\', '/')).toLowerCase()
  if (name === 'cmd' || name === 'cmd.exe')
    return 'cmd'
  if (
    name === 'powershell'
    || name === 'powershell.exe'
    || name === 'pwsh'
    || name === 'pwsh.exe'
    || (platform === 'win32' && !name)
  ) {
    return 'powershell'
  }
  if (name === 'fish' || name === 'fish.exe')
    return 'fish'
  return 'posix'
}

function buildArgs(entryArg: string, port: number, remote: boolean) {
  return [
    entryArg,
    `--port ${port}`,
    remote ? '--remote' : '',
  ].filter(Boolean).join(' ')
}

export function formatDevCommand({
  command,
  entry,
  port,
  remote = false,
  shell = '',
  platform = process.platform,
}: FormatDevCommandOptions) {
  const entryName = basename(entry)
  const quotedEntry = JSON.stringify(entryName)
  const shellKind = detectShellKind(shell, platform)

  const withQuotedArgs = command.replace(SINGLE_QUOTED_ARGS_RE, (_match, inner: string) => {
    if (shellKind === 'cmd') {
      const escapedEntry = quotedEntry.replaceAll('"', '\\"')
      const escapedInner = inner.replaceAll('"', '\\"')
      // eslint-disable-next-line no-template-curly-in-string
      return `"${escapedInner.replaceAll('${args}', buildArgs(escapedEntry, port, remote))}"`
    }

    if (shellKind === 'powershell') {
      const psEntry = (platform === 'win32'
        ? quotedEntry.replaceAll('"', '\\"')
        : quotedEntry)
        .replaceAll('\'', '\'\'')
      // eslint-disable-next-line no-template-curly-in-string
      return `'${inner.replaceAll('${args}', buildArgs(psEntry, port, remote))}'`
    }

    const escapedEntry = shellKind === 'fish'
      ? quotedEntry.replaceAll('\'', '\\\'')
      : quotedEntry.replaceAll('\'', '\'\\\'\'')
    // eslint-disable-next-line no-template-curly-in-string
    return `'${inner.replaceAll('${args}', buildArgs(escapedEntry, port, remote))}'`
  })

  return withQuotedArgs
    // eslint-disable-next-line no-template-curly-in-string
    .replaceAll('${args}', buildArgs(quotedEntry, port, remote))
    // eslint-disable-next-line no-template-curly-in-string
    .replaceAll('${port}', `${port}`)
}
