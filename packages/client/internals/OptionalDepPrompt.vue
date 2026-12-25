<script setup lang="ts">
import type { OptionalDepRequest } from '@slidev/types'
import { computed, onMounted, onUnmounted, ref } from 'vue'

const OPTIONAL_DEPS_WS_EVENT = 'slidev:optional-deps'
const OPTIONAL_DEP_REQUEST_EVENT = 'slidev:optional-dep-request'

const items = ref<OptionalDepRequest[]>([])
const dismissed = ref<Set<string>>(new Set())
const focusedPackage = ref<string | null>(null)

const baseUrl = import.meta.env.BASE_URL.replace(/\/$/, '')

const visibleItems = computed(() => {
  const visible = items.value.filter(item => !dismissed.value.has(item.packageName))
  if (focusedPackage.value) {
    const idx = visible.findIndex(item => item.packageName === focusedPackage.value)
    if (idx > 0) {
      return [
        visible[idx],
        ...visible.slice(0, idx),
        ...visible.slice(idx + 1),
      ]
    }
  }
  return visible
})

const activeItem = computed(() => visibleItems.value[0])

function applyItems(next: OptionalDepRequest[]) {
  items.value = next
  // Re-surface any package that entered an error state
  const nextDismissed = new Set(dismissed.value)
  for (const item of next) {
    if (item.status === 'error')
      nextDismissed.delete(item.packageName)
  }
  dismissed.value = nextDismissed
}

async function fetchItems() {
  try {
    const res = await fetch(`${baseUrl}/__slidev/optional-deps`)
    if (!res.ok)
      return
    const data = await res.json() as { items?: OptionalDepRequest[] }
    if (Array.isArray(data.items))
      applyItems(data.items)
  }
  catch { }
}

function dismiss(pkgName: string) {
  const next = new Set(dismissed.value)
  next.add(pkgName)
  dismissed.value = next
}

async function install(item: OptionalDepRequest) {
  if (item.status === 'installing' || item.status === 'installed')
    return

  applyItems(items.value.map(i =>
    i.packageName === item.packageName
      ? { ...i, status: 'installing', error: undefined }
      : i,
  ))

  try {
    const res = await fetch(`${baseUrl}/__slidev/optional-deps/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packageName: item.packageName }),
    })
    const data = await res.json().catch(() => ({})) as { item?: OptionalDepRequest, error?: string }
    if (data.item) {
      applyItems(items.value.map(i =>
        i.packageName === item.packageName
          ? data.item!
          : i,
      ))
    }
    else if (!res.ok) {
      applyItems(items.value.map(i =>
        i.packageName === item.packageName
          ? { ...i, status: 'error', error: data.error || `Install failed (${res.status})` }
          : i,
      ))
    }
  }
  catch (err) {
    applyItems(items.value.map(i =>
      i.packageName === item.packageName
        ? {
            ...i,
            status: 'error',
            error: err instanceof Error
              ? err.message
              : String(err),
          }
        : i,
    ))
  }
}

function onHotUpdate(payload: OptionalDepRequest[]) {
  if (Array.isArray(payload))
    applyItems(payload)
}

function onOptionalDepRequest(event: Event) {
  const pkgName = (event as CustomEvent<{ packageName?: string }>).detail?.packageName
  if (pkgName) {
    const next = new Set(dismissed.value)
    next.delete(pkgName)
    dismissed.value = next
    focusedPackage.value = pkgName
  }
  fetchItems()
}

onMounted(() => {
  fetchItems()
  import.meta.hot?.on(OPTIONAL_DEPS_WS_EVENT, onHotUpdate)
  window.addEventListener(OPTIONAL_DEP_REQUEST_EVENT, onOptionalDepRequest)
})

onUnmounted(() => {
  import.meta.hot?.off(OPTIONAL_DEPS_WS_EVENT, onHotUpdate)
  window.removeEventListener(OPTIONAL_DEP_REQUEST_EVENT, onOptionalDepRequest)
})
</script>

<template>
  <Transition name="slidev-optional-dep">
    <aside
      v-if="activeItem"
      role="dialog"
      aria-label="Optional dependency required"
      data-testid="optional-dep-prompt"
      class="slidev-optional-dep-prompt fixed bottom-4 right-4 z-modal w-96 max-w-[calc(100vw-2rem)] rounded-lg bg-main text-main border border-main shadow-xl p-4 flex flex-col gap-3"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <img
            src="../assets/logo.svg"
            alt="Slidev"
            class="w-6 h-6 shrink-0 select-none"
          >
          <div class="min-w-0">
            <h2 class="text-sm font-semibold leading-tight">
              Optional dependency required
            </h2>
            <p v-if="visibleItems.length > 1" class="text-[11px] opacity-60 mt-0.5">
              1 of {{ visibleItems.length }} missing packages
            </p>
          </div>
        </div>
        <button
          type="button"
          class="slidev-icon-btn !p-1 opacity-60 hover:opacity-100 shrink-0"
          aria-label="Close"
          title="Close"
          @click="dismiss(activeItem.packageName)"
        >
          <div class="i-carbon:close text-sm" />
        </button>
      </div>

      <p class="text-xs leading-relaxed opacity-85">
        <span class="font-medium">{{ activeItem.purpose }}</span>
        requires
        <code class="px-1.5 py-0.5 rounded bg-active border border-main font-mono text-[11px]">{{ activeItem.packageName }}</code>.
      </p>

      <div class="flex items-center gap-2 rounded-md bg-active/70 border border-main px-2.5 py-2 font-mono text-xs overflow-x-auto">
        <span class="opacity-45 select-none">$</span>
        <code class="whitespace-nowrap">{{ activeItem.command }}</code>
      </div>

      <div
        v-if="activeItem.status === 'error' && activeItem.error"
        role="alert"
        class="rounded-md bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 px-2.5 py-2 text-xs leading-snug break-words"
      >
        {{ activeItem.error }}
      </div>

      <div class="flex items-center justify-end gap-2 pt-0.5">
        <button
          type="button"
          class="px-3 py-1.5 rounded-md text-xs font-medium border border-main bg-transparent hover:bg-active transition cursor-pointer"
          :disabled="activeItem.status === 'installing'"
          @click="dismiss(activeItem.packageName)"
        >
          Dismiss
        </button>
        <button
          type="button"
          class="px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-white hover:opacity-90 disabled:opacity-65 transition inline-flex items-center gap-1.5 cursor-pointer"
          :disabled="activeItem.status === 'installing' || activeItem.status === 'installed'"
          @click="install(activeItem)"
        >
          <div v-if="activeItem.status === 'installing'" class="i-svg-spinners:90-ring-with-bg text-sm" />
          <div v-else-if="activeItem.status === 'installed'" class="i-carbon:checkmark text-sm" />
          <div v-else class="i-carbon:download text-sm" />
          <span v-if="activeItem.status === 'installing'">Installing…</span>
          <span v-else-if="activeItem.status === 'installed'">Installed — reloading…</span>
          <span v-else-if="activeItem.status === 'error'">Retry install</span>
          <span v-else>Install</span>
        </button>
      </div>
    </aside>
  </Transition>
</template>

<style scoped>
.slidev-optional-dep-enter-active,
.slidev-optional-dep-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.slidev-optional-dep-enter-from,
.slidev-optional-dep-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
