import type { ExportArgs, ResolvedSlidevOptions } from '@slidev/types'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'pathe'

export function getHtmlOutput(args: ExportArgs, options: ResolvedSlidevOptions) {
  const filename = args.output || options.data.config.exportFilename || `${basename(options.entry, '.md')}-export`
  return resolve(filename.endsWith('.html')
    ? filename
    : `${filename}.html`)
}

export async function exportHtml(options: ResolvedSlidevOptions, args: ExportArgs) {
  const output = getHtmlOutput(args, options)
  const temporary = await fs.mkdtemp(join(tmpdir(), 'slidev-html-'))
  try {
    const [{ buildPresentation }, { createSingleFilePlugin }] = await Promise.all([
      import('./build'),
      import('../vite/singlefile'),
    ])
    await buildPresentation(options, {
      base: './',
      plugins: [
        createSingleFilePlugin(options),
      ],
      build: { outDir: temporary, emptyOutDir: true },
    })
    const html = await fs.readFile(join(temporary, 'index.html'), 'utf8')
    await fs.mkdir(dirname(output), { recursive: true })
    await fs.writeFile(output, html, 'utf8')
    return output
  }
  finally {
    await fs.rm(temporary, { recursive: true, force: true })
  }
}
