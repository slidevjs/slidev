import { defineContextMenuSetup } from '@slidev/types'
import { computed } from 'vue'
import { useDrawings } from '../client/useDrawings'

// @unocss-include

export default defineContextMenuSetup((items) => {
  const { drawingAllowed, drawingEnabled } = useDrawings()

  return computed(() => [
    ...items.value,
    {
      icon: 'i-carbon:pen',
      label: drawingEnabled.value ? 'Hide drawing toolbar' : 'Show drawing toolbar',
      action: () => (drawingEnabled.value = !drawingEnabled.value),
      show: drawingAllowed.value,
    },
  ])
})
