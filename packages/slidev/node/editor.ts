import type { ChildProcess } from 'node:child_process'
import { execFile, spawn } from 'node:child_process'
import process from 'node:process'

const RE_LINE_BREAK = /[\r\n]/
const RE_SIMPLE_WINDOWS_COMMAND = /^[\w.-]+$/

function assertNoLineBreaks(value: string) {
  if (RE_LINE_BREAK.test(value))
    throw new TypeError('Editor command and path cannot contain line breaks on Windows')
}

function escapeWindowsPercent(value: string): string {
  // Neutralize %VAR% expansion inside cmd.exe (requires /e:on).
  return value.replace(/%/g, '%%cd:~,%')
}

/**
 * Quote one argument for a Windows command line parsed by cmd.exe and batch shims.
 */
export function quoteWindowsArgument(value: string): string {
  assertNoLineBreaks(value)
  const escaped = value
    .replace(/(\\*)"/g, '$1$1""')
    .replace(/(\\*)$/, '$1$1')
  return escapeWindowsPercent(`"${escaped}"`)
}

/**
 * Format an editor command for cmd.exe.
 * Bare command names (e.g. `code` or `code.cmd`) are left unquoted so cmd.exe
 * preserves `%~dp0` for batch shims resolved from PATH.
 */
export function quoteWindowsCommand(command: string): string {
  assertNoLineBreaks(command)
  const normalized = command.replace(/"/g, '').replace(/\//g, '\\')
  if (RE_SIMPLE_WINDOWS_COMMAND.test(normalized))
    return normalized
  return escapeWindowsPercent(`"${normalized}"`)
}

export function windowsEditorLaunch(editor: string, file: string, comspec = process.env.ComSpec || 'cmd.exe') {
  // /s strips only the outer quotes, /e:on enables %cd:~,% escaping, and /v:off
  // disables !VAR! delayed expansion. Going through cmd.exe lets .cmd / .bat
  // shims run, which Node refuses to spawn directly after CVE-2024-27980 (EINVAL).
  const command = `${quoteWindowsCommand(editor)} ${quoteWindowsArgument(file)}`
  return {
    command: comspec,
    args: [
      '/d',
      '/e:on',
      '/v:off',
      '/s',
      '/c',
      `"${command}"`,
    ],
  }
}

export function launchEditor(
  editor: string,
  file: string,
  onError: (error: Error) => void,
  platform: NodeJS.Platform = process.platform,
): ChildProcess {
  if (platform === 'win32') {
    const spec = windowsEditorLaunch(editor, file)
    const child = spawn(spec.command, spec.args, {
      stdio: 'ignore',
      windowsHide: true,
      windowsVerbatimArguments: true,
    })
    child.on('error', onError)
    child.on('exit', (code) => {
      if (code)
        onError(new Error(`${editor} exited with code ${code}`))
    })
    return child
  }

  return execFile(editor, [file], (error) => {
    if (error)
      onError(error)
  })
}
