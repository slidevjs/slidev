import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'pathe'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

const templates = [
  {
    templateDir: resolve(__dirname, 'template-starter'),
    demoDir: resolve(__dirname, '../../demo/starter'),
  },
  {
    templateDir: resolve(__dirname, 'template-full-demo'),
    demoDir: resolve(__dirname, '../../demo/full-demo'),
  },
]

const copiedFiles = [
  'slides.md',
  'pages/imported-slides.md',
  'snippets/external.ts',
]

async function main() {
  for (const { templateDir, demoDir } of templates) {
    await Promise.all(
      copiedFiles.map(async (relativePath) => {
        const sourcePath = resolve(demoDir, relativePath)
        const targetPath = resolve(templateDir, relativePath)
        if (existsSync(targetPath))
          await fs.rm(targetPath, { recursive: true, force: true })

        await fs.mkdir(dirname(targetPath), { recursive: true })
        await fs.copyFile(sourcePath, targetPath)
      }),
    )
  }
  // eslint-disable-next-line no-console
  console.log('done...')
}

main()
