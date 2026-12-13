import type { ChildProcess } from 'node:child_process'
import { execFile, spawn } from 'node:child_process'
import process from 'node:process'

/**
 * Quote one argument for a Windows command line that cmd.exe will parse.
 * Follows the quoting rules used by cross-spawn.
 */
export function quoteWindowsArgument(value: string): string {
  let quoted = String(value)
  quoted = quoted.replace(/(\\*)"/g, '$1$1\\"')
  quoted = quoted.replace(/(\\*)$/, '$1$1')
  quoted = `"${quoted}"`
  quoted = quoted.replace(/([()%!^"<>&|;, *?])/g, '^$1')
  return quoted
}

export function windowsEditorLaunch(editor: string, file: string, comspec = process.env.ComSpec || 'cmd.exe') {
  // /s makes cmd strip the outer quotes and keep the quoted editor and file.
  // Going through cmd lets .cmd / .bat editor shims run, which Node refuses
  // to spawn directly after the CVE-2024-27980 fix (spawn EINVAL).
  const command = `${quoteWindowsArgument(editor)} ${quoteWindowsArgument(file)}`
  return {
    command: comspec,
    args: ['/d', '/s', '/c', `"${command}"`],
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
