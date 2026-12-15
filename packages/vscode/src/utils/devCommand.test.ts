import { describe, expect, it } from 'vitest'
import { formatDevCommand } from './devCommand'

// eslint-disable-next-line no-template-curly-in-string
const DEFAULT_COMMAND = 'npm exec -c \'slidev ${args}\''

describe('formatDevCommand', () => {
  it('formats the default command for POSIX shells with spaces in the filename', () => {
    expect(formatDevCommand({
      command: DEFAULT_COMMAND,
      entry: '/work/deck/my slides.md',
      port: 3030,
      shell: '/bin/bash',
      platform: 'linux',
    })).toBe('npm exec -c \'slidev "my slides.md" --port 3030\'')
  })

  it('escapes apostrophes in filenames for POSIX single-quoted commands', () => {
    expect(formatDevCommand({
      command: DEFAULT_COMMAND,
      entry: '/work/deck/bob\'s slides.md',
      port: 3030,
      shell: '/bin/zsh',
      platform: 'darwin',
    })).toBe('npm exec -c \'slidev "bob\'\\\'\'s slides.md" --port 3030\'')
  })

  it('escapes inner double quotes for Windows PowerShell so npm.cmd does not fail with EUSAGE', () => {
    expect(formatDevCommand({
      command: DEFAULT_COMMAND,
      entry: 'C:/work/deck/my slides.md',
      port: 3030,
      shell: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      platform: 'win32',
    })).toBe('npm exec -c \'slidev \\"my slides.md\\" --port 3030\'')

    expect(formatDevCommand({
      command: DEFAULT_COMMAND,
      entry: 'C:/work/deck/bob\'s slides.md',
      port: 3030,
      shell: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
      platform: 'win32',
    })).toBe('npm exec -c \'slidev \\"bob\'\'s slides.md\\" --port 3030\'')
  })

  it('defaults to PowerShell escaping on win32 when env.shell is empty', () => {
    expect(formatDevCommand({
      command: DEFAULT_COMMAND,
      entry: 'C:/work/deck/my slides.md',
      port: 3030,
      shell: '',
      platform: 'win32',
    })).toBe('npm exec -c \'slidev \\"my slides.md\\" --port 3030\'')
  })

  it('rewrites single-quoted -c commands to double quotes for Windows cmd.exe', () => {
    expect(formatDevCommand({
      command: DEFAULT_COMMAND,
      entry: 'C:/work/deck/my slides.md',
      port: 3030,
      shell: 'C:\\Windows\\System32\\cmd.exe',
      platform: 'win32',
    })).toBe('npm exec -c "slidev \\"my slides.md\\" --port 3030"')
  })

  it('keeps POSIX quoting for Git Bash on Windows', () => {
    expect(formatDevCommand({
      command: DEFAULT_COMMAND,
      entry: 'C:/work/deck/my slides.md',
      port: 3030,
      shell: 'C:\\Program Files\\Git\\bin\\bash.exe',
      platform: 'win32',
    })).toBe('npm exec -c \'slidev "my slides.md" --port 3030\'')
  })

  it('supports fish single-quote escaping', () => {
    expect(formatDevCommand({
      command: DEFAULT_COMMAND,
      entry: '/work/deck/bob\'s slides.md',
      port: 3030,
      shell: '/usr/bin/fish',
      platform: 'linux',
    })).toBe('npm exec -c \'slidev "bob\\\'s slides.md" --port 3030\'')
  })

  it('does not add backslash-escaped quotes for custom commands without single quotes', () => {
    expect(formatDevCommand({
      // eslint-disable-next-line no-template-curly-in-string
      command: 'pnpm slidev ${args} --base /proxy/${port}/',
      entry: 'C:/work/deck/my slides.md',
      port: 3031,
      remote: true,
      shell: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      platform: 'win32',
    })).toBe('pnpm slidev "my slides.md" --port 3031 --remote --base /proxy/3031/')
  })

  it('keeps PowerShell double quotes unescaped on non-Windows platforms and forwards --remote', () => {
    expect(formatDevCommand({
      command: DEFAULT_COMMAND,
      entry: '/work/deck/bob\'s slides.md',
      port: 3030,
      remote: true,
      shell: '/usr/local/bin/pwsh',
      platform: 'darwin',
    })).toBe('npm exec -c \'slidev "bob\'\'s slides.md" --port 3030 --remote\'')
  })
})
