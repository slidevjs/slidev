<script setup lang="ts">
import type Fuse from 'fuse.js'
import { computed, ref, shallowRef, watch } from 'vue'
import TitleRenderer from '#slidev/title-renderer'
import { useNav } from '../composables/useNav'
import { activeElement, showGotoDialog } from '../state'

const container = ref<HTMLDivElement>()
const input = ref<HTMLInputElement>()
const list = ref<HTMLUListElement>()
const items = ref<HTMLLIElement[]>()
const text = ref('')
const selectedIndex = ref(0)

const { go, slides } = useNav()

const FuseCtor = shallowRef<typeof Fuse>()
let loadingFuse: Promise<void> | undefined
function ensureFuse() {
  if (FuseCtor.value || loadingFuse)
    return
  loadingFuse = import('fuse.js').then((m) => {
    FuseCtor.value = m.default
  })
}

function notNull<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined
}

const slideItems = computed(() => slides.value.map(i => i.meta?.slide).filter(notNull))

const fuse = computed(() => {
  const FuseClass = FuseCtor.value
  if (!FuseClass)
    return null
  return new FuseClass(slideItems.value, {
    keys: ['no', 'title'],
    threshold: 0.3,
    shouldSort: true,
    minMatchCharLength: 1,
  })
})

const path = computed(() => text.value.startsWith('/')
  ? text.value.substring(1)
  : text.value)
const result = computed(() => {
  if (!path.value)
    return []
  if (fuse.value)
    return fuse.value.search(path.value).map(result => result.item)
  const query = path.value.toLowerCase()
  return slideItems.value.filter(item =>
    String(item.no) === query || item.title?.toLowerCase().includes(query),
  )
})
const valid = computed(() => !!result.value.length)

function onKeydown(event: KeyboardEvent) {
  // While an IME composes text, these keys confirm, cancel, or pick a candidate.
  // Safari sends the confirming Enter after `compositionend`, with the key code 229.
  if (event.isComposing || event.keyCode === 229)
    return
  if (event.key === 'Enter')
    goTo()
  else if (event.key === 'Escape')
    close()
  else if (event.key === 'ArrowDown')
    focusDown(event)
  else if (event.key === 'ArrowUp')
    focusUp(event)
}

function goTo() {
  if (valid.value) {
    const item = result.value.at(selectedIndex.value || 0)
    if (item)
      go(item.no)
  }
  close()
}

function close() {
  text.value = ''
  showGotoDialog.value = false
}

function focusDown(event: Event) {
  event.preventDefault()
  selectedIndex.value++
  if (selectedIndex.value >= result.value.length)
    selectedIndex.value = 0
  scroll()
}

function focusUp(event: Event) {
  event.preventDefault()
  selectedIndex.value--
  if (selectedIndex.value <= -2)
    selectedIndex.value = result.value.length - 1
  scroll()
}

function scroll() {
  const item = items.value?.[selectedIndex.value]
  if (item && list.value) {
    if (item.offsetTop + item.offsetHeight > list.value.offsetHeight + list.value.scrollTop) {
      list.value.scrollTo({
        behavior: 'smooth',
        top: item.offsetTop + item.offsetHeight - list.value.offsetHeight + 1,
      })
    }
    else if (item.offsetTop < list.value.scrollTop) {
      list.value.scrollTo({
        behavior: 'smooth',
        top: item.offsetTop,
      })
    }
  }
}

function updateText(event: Event) {
  ensureFuse()
  selectedIndex.value = 0
  text.value = (event.target as HTMLInputElement).value
}

function select(no: number) {
  go(no)
  close()
}

watch(showGotoDialog, async (show) => {
  if (show) {
    ensureFuse()
    text.value = ''
    selectedIndex.value = 0
    // delay the focus to avoid the g character coming from the key that triggered showGotoDialog
    setTimeout(() => input.value?.focus(), 0)
  }
  else {
    input.value?.blur()
  }
})

watch(activeElement, () => {
  if (!container.value?.contains(activeElement.value as Node))
    close()
})
</script>

<template>
  <div
    id="slidev-goto-dialog"
    ref="container"
    class="fixed right-3 sm:right-5 transition-all w-[min(22.5rem,calc(100vw-1.5rem))]"
    :class="showGotoDialog ? 'top-3 sm:top-5' : '-top-20 op0 pointer-events-none'"
  >
    <div
      class="bg-main transform"
      shadow="~"
      p="x-4 y-2"
      border="~ transparent rounded dark:main"
    >
      <input
        id="slidev-goto-input"
        ref="input"
        :value="text"
        type="text"
        :disabled="!showGotoDialog"
        class="w-full outline-none bg-transparent"
        placeholder="Goto..."
        :class="{ 'text-red-400': !valid && text }"
        @keydown="onKeydown"
        @input="updateText"
      >
    </div>
    <div
      v-if="showGotoDialog && result.length > 0"
      ref="list"
      class="autocomplete-list"
      shadow="~"
      border="~ transparent rounded dark:main"
    >
      <ul table w-full border-collapse>
        <li
          v-for="(item, index) of result"
          ref="items"
          :key="item.id"
          role="button"
          tabindex="0"
          cursor-pointer
          hover="op100"
          table-row
          items-center
          :border="index === 0 ? undefined : 't main'"
          :class="selectedIndex === index ? 'bg-active op100' : 'op80'"
          @click.stop.prevent="select(item.no)"
        >
          <div text-right op50 text-sm table-cell py-2 pl-4 pr-3 vertical-middle>
            {{ item.no }}
          </div>
          <TitleRenderer table-cell py-2 pr-4 w-full :no="item.no" />
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.autocomplete-list {
  --uno: bg-main mt-1;
  overflow: auto;
  max-height: calc(100vh - 100px);
  max-height: calc(100dvh - 100px);
}

.autocomplete {
  cursor: pointer;
}
</style>
