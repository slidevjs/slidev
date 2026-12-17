export type ScreenshotResult = { slideIndex: number, clickIndex: number, dataUrl: string }[]

export async function createPngArchive(pngs: ScreenshotResult) {
  const { createTarGzip } = await import('nanotar')
  const frameCounts = new Map<number, number>()
  for (const { slideIndex } of pngs)
    frameCounts.set(slideIndex, (frameCounts.get(slideIndex) ?? 0) + 1)

  return createTarGzip(
    pngs.map(({ slideIndex, clickIndex, dataUrl }) => ({
      name: frameCounts.get(slideIndex) === 1
        ? `${slideIndex}.png`
        : `${slideIndex}-${clickIndex}.png`,
      data: new Uint8Array(atob(dataUrl.split(',')[1]).split('').map(char => char.charCodeAt(0))),
    })),
  )
}
