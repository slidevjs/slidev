import type { VirtualModuleTemplate } from './types'

// A title like `1. Intro` or `- Intro` would start a list on its own, unlike in a heading
const RE_BLOCK_MARKER = /^(?:\d+(?=[.)](?:\s|$))|(?=(?:[-+*]|#{1,6})(?:\s|$)|>))/

function renderTitle(title = '') {
  return title.replace(RE_BLOCK_MARKER, '$&\\')
}

export const templateTitleRendererMd: VirtualModuleTemplate = {
  id: '/@slidev/title-renderer.md',
  getContent({ data }) {
    const lines = data.slides
      .map(({ title }, i) => `<template ${i === 0
        ? 'v-if'
        : 'v-else-if'}="no === ${i + 1}">\n\n${renderTitle(title)}\n\n</template>`)

    lines.push(
      `<script setup lang="ts">`,
      `import { useSlideContext } from '@slidev/client/context.ts'`,
      `import { computed } from 'vue'`,
      `const props = defineProps<{ no?: number | string }>()`,
      `const { $page } = useSlideContext()`,
      `const no = computed(() => +(props.no ?? $page.value))`,
      `</script>`,
    )

    return lines.join('\n')
  },
}

export const templateTitleRenderer: VirtualModuleTemplate = {
  id: '/@slidev/title-renderer',
  async getContent() {
    return 'export { default } from "/@slidev/title-renderer.md"'
  },
}
