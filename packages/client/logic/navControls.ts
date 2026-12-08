export const NAV_CORNER_TRIGGER_SIZE = 48

const INTERACTIVE_ELEMENT_SELECTOR = [
  'a',
  'button',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  'video',
  'audio',
  '[role="button"]',
  '[role="link"]',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE_ELEMENT_SELECTOR) !== null
}

export interface NavCornerCheckInput {
  clientX: number
  clientY: number
  containerRect: Pick<DOMRectReadOnly, 'left' | 'bottom'>
  target: EventTarget | null
}

export function shouldRevealNavControls({
  clientX,
  clientY,
  containerRect,
  target,
}: NavCornerCheckInput): boolean {
  const dx = clientX - containerRect.left
  const dy = containerRect.bottom - clientY
  const inCorner = dx >= 0 && dx <= NAV_CORNER_TRIGGER_SIZE
    && dy >= 0 && dy <= NAV_CORNER_TRIGGER_SIZE
  return inCorner && !isInteractiveTarget(target)
}
