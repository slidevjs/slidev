import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib'

const run = promisify(execFile)
const cli = fileURLToPath(new URL('../packages/slidev/bin/slidev.mjs', import.meta.url))

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

async function inspectPdf(filePath: string) {
  const bytes = await fs.readFile(filePath)
  const doc = await PDFDocument.load(bytes)
  const { catalog } = doc
  const structTreeRoot = catalog.get(PDFName.of('StructTreeRoot'))
  const markInfoRef = catalog.get(PDFName.of('MarkInfo'))
  const outlines = catalog.get(PDFName.of('Outlines'))

  let marked: string | null = null
  if (markInfoRef) {
    const markInfo = doc.context.lookup(markInfoRef)
    if (markInfo instanceof PDFDict)
      marked = markInfo.get(PDFName.of('Marked'))?.toString() ?? null
  }

  const alts: string[] = []
  const roles = new Set<string>()
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict))
      continue

    const alt = obj.get(PDFName.of('Alt'))
    if (alt) {
      const resolved = doc.context.lookup(alt)
      if (resolved instanceof PDFString || resolved instanceof PDFHexString)
        alts.push(resolved.decodeText())
    }

    const role = obj.get(PDFName.of('S'))
    if (role instanceof PDFName && obj.has(PDFName.of('P')))
      roles.add(role.toString())
  }

  return {
    pages: doc.getPageCount(),
    hasStructTreeRoot: Boolean(structTreeRoot),
    hasMarkInfo: Boolean(markInfoRef),
    marked,
    hasOutlines: Boolean(outlines),
    alts,
    roles: [...roles],
  }
}

test('PDF export produces tagged PDFs by default (with TOC and notes) and supports --no-tagged', async () => {
  test.setTimeout(120_000)

  const workDir = await fs.mkdtemp(join(tmpdir(), 'slidev-pdf-tagged-e2e-'))
  try {
    await fs.mkdir(join(workDir, 'public'), { recursive: true })
    await fs.writeFile(join(workDir, 'public/sample.png'), TINY_PNG)
    await fs.writeFile(join(workDir, 'slides.md'), `---
theme: none
title: Tagged PDF E2E
monaco: false
fonts:
  provider: none
---

# Welcome to Slidev

<img src="/sample.png" width="64" height="64" alt="Slidev test image">

<!--
Speaker note for slide one.
-->

---

# Second Slide

Accessible paragraph with [Slidev Docs](https://sli.dev).
`)

    // 1. Default export with TOC: tagged + outlines + image alt text preserved through pdf-lib & outline-pdf
    const taggedPdf = join(workDir, 'tagged.pdf')
    await run(process.execPath, [
      cli,
      'export',
      '--with-toc',
      '--output',
      taggedPdf,
      'slides.md',
    ], { cwd: workDir, timeout: 110_000 })

    const taggedInfo = await inspectPdf(taggedPdf)
    expect(taggedInfo.pages).toBe(2)
    expect(taggedInfo.hasStructTreeRoot).toBe(true)
    expect(taggedInfo.hasMarkInfo).toBe(true)
    expect(taggedInfo.marked).toBe('true')
    expect(taggedInfo.hasOutlines).toBe(true)
    expect(taggedInfo.alts).toContain('Slidev test image')
    expect(taggedInfo.roles).toContain('/H1')
    expect(taggedInfo.roles).toContain('/Figure')

    // 2. Opt-out via --no-tagged
    const untaggedPdf = join(workDir, 'untagged.pdf')
    await run(process.execPath, [
      cli,
      'export',
      '--no-tagged',
      '--output',
      untaggedPdf,
      'slides.md',
    ], { cwd: workDir, timeout: 110_000 })

    const untaggedInfo = await inspectPdf(untaggedPdf)
    expect(untaggedInfo.pages).toBe(2)
    expect(untaggedInfo.hasStructTreeRoot).toBe(false)
    expect(untaggedInfo.hasMarkInfo).toBe(false)

    // 3. export-notes produces a tagged PDF by default
    const notesPdf = join(workDir, 'notes.pdf')
    await run(process.execPath, [
      cli,
      'export-notes',
      '--output',
      notesPdf,
      'slides.md',
    ], { cwd: workDir, timeout: 110_000 })

    const notesInfo = await inspectPdf(notesPdf)
    expect(notesInfo.hasStructTreeRoot).toBe(true)
    expect(notesInfo.hasMarkInfo).toBe(true)
    expect(notesInfo.marked).toBe('true')
  }
  finally {
    await fs.rm(workDir, { recursive: true, force: true })
  }
})
