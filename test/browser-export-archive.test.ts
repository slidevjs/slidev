import { parseTarGzip } from 'nanotar'
import { expect, it } from 'vitest'
import { createPngArchive } from '../packages/client/logic/pngArchive'

it('preserves PNG bytes and order for nonconsecutive click steps', async () => {
  const archive = await createPngArchive([
    { slideIndex: 0, clickIndex: 0, dataUrl: 'data:image/png;base64,AA==' },
    { slideIndex: 1, clickIndex: 0, dataUrl: 'data:image/png;base64,AQ==' },
    { slideIndex: 1, clickIndex: 2, dataUrl: 'data:image/png;base64,Ag==' },
    { slideIndex: 2, clickIndex: 3, dataUrl: 'data:image/png;base64,/w==' },
  ])
  const files = await parseTarGzip(archive)
  const names = files.map(file => file.name)
  expect(names).toEqual(['0.png', '1-0.png', '1-2.png', '2.png'])
  expect(new Set(names).size).toBe(files.length)
  expect(files.map(file => file.data)).toEqual([
    Uint8Array.of(0),
    Uint8Array.of(1),
    Uint8Array.of(2),
    Uint8Array.of(255),
  ])
})
