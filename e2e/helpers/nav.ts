import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

export async function waitForSlideReady(page: Page) {
  await expect(page.locator('#slide-content')).toBeVisible()
}

export async function waitForSlide(page: Page, no: number) {
  await expect(page.locator(`#slideshow .slidev-page-${no}.slidev-page-active [class*="slidev-layout"]`).first()).toBeVisible()
}

export async function goPage(page: Page, no: number) {
  await page.keyboard.press('g')
  const input = page.locator('#slidev-goto-input')
  await expect(input).toBeEnabled()
  await expect(input).toBeFocused()
  await input.fill(`${no}`)
  await input.press('Enter')
  await expect(page).toHaveURL(`/${no}`)
  // Wait for goto dialog to close and the async slide component to finish mounting
  await expect(input).toBeDisabled()
  await waitForSlide(page, no)
}
