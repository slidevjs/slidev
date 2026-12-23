export function parsePreviewAction(data: { type: unknown, command?: unknown, args?: unknown, url?: unknown }) {
  if (data.type === 'open-external' && typeof data.url === 'string') {
    try {
      const url = new URL(data.url)
      if (url.protocol === 'http:' || url.protocol === 'https:')
        return { type: 'open-external', url: url.href } as const
    }
    catch {
      return
    }
  }
  if (data.type !== 'command')
    return

  const { command, args = [] } = data
  if (!Array.isArray(args))
    return
  switch (command) {
    case 'start-dev':
    case 'choose-entry':
    case 'add-entry':
    case 'config-port':
      if (args.length === 0)
        return { type: 'command', command, args: [] } as const
      break
    case 'goto': {
      const [filepath, index] = args
      if (args.length === 2 && typeof filepath === 'string' && filepath.trim() && Number.isSafeInteger(index) && index >= 0) {
        return {
          type: 'command',
          command,
          args: [filepath, index],
        } as const
      }
    }
  }
}
