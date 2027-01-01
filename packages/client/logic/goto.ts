/**
 * Computes the next highlighted index in the Goto autocomplete list.
 * Wraps seamlessly at both ends and stays at 0 when the list is empty.
 */
export function moveGotoIndex(current: number, delta: 1 | -1, length: number): number {
  if (length <= 0)
    return 0
  if (delta > 0) {
    if (current < 0 || current >= length - 1)
      return 0
    return current + 1
  }
  if (current <= 0 || current >= length)
    return length - 1
  return current - 1
}
