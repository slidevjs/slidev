<script setup lang="ts">
export type LayoutName
  = | 'center'
    | 'cover'
    | 'default'
    | 'end'
    | 'fact'
    | 'full'
    | 'iframe'
    | 'iframe-left'
    | 'iframe-right'
    | 'image'
    | 'image-left'
    | 'image-right'
    | 'intro'
    | 'none'
    | 'quote'
    | 'section'
    | 'statement'
    | 'two-cols'
    | 'two-cols-header'

defineProps<{
  name: LayoutName
}>()
</script>

<template>
  <figure class="layout-illustration my-4" :aria-label="`Illustration of the ${name} layout`">
    <div
      class="layout-frame relative aspect-video w-full max-w-[320px] overflow-hidden rounded-lg border border-$vp-c-divider bg-$vp-c-bg-soft shadow-sm select-none"
      :class="{
        'bg-black! border-neutral-800!': name === 'end',
      }"
    >
      <!-- center -->
      <div v-if="name === 'center'" class="h-full w-full grid place-items-center p-5">
        <div class="flex flex-col items-center gap-2 w-2/3">
          <div class="h-3 w-3/4 rounded-sm bg-primary/70" />
          <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-4/5 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
      </div>

      <!-- cover -->
      <div v-else-if="name === 'cover'" class="relative h-full w-full flex flex-col justify-center p-6">
        <div class="absolute right-0 top-0 h-20 w-20 rounded-bl-full bg-primary/15" />
        <div class="flex flex-col gap-2 w-4/5">
          <div class="h-4 w-4/5 rounded-sm bg-primary/80" />
          <div class="h-2.5 w-3/5 rounded-sm bg-$vp-c-text-3 opacity-40" />
        </div>
        <div class="mt-auto flex items-center gap-2 pt-3">
          <div class="h-2 w-12 rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-8 rounded-sm bg-$vp-c-text-3 opacity-20" />
        </div>
      </div>

      <!-- default -->
      <div v-else-if="name === 'default'" class="h-full w-full flex flex-col gap-2.5 p-5">
        <div class="h-3.5 w-2/5 rounded-sm bg-primary/70 mb-1" />
        <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
        <div class="h-2 w-11/12 rounded-sm bg-$vp-c-text-3 opacity-30" />
        <div class="h-2 w-4/5 rounded-sm bg-$vp-c-text-3 opacity-30" />
        <div class="mt-1 flex flex-col gap-1.5 pl-2">
          <div class="flex items-center gap-1.5">
            <div class="h-1.5 w-1.5 rounded-full bg-primary/60 shrink-0" />
            <div class="h-1.5 w-3/5 rounded-sm bg-$vp-c-text-3 opacity-25" />
          </div>
          <div class="flex items-center gap-1.5">
            <div class="h-1.5 w-1.5 rounded-full bg-primary/60 shrink-0" />
            <div class="h-1.5 w-1/2 rounded-sm bg-$vp-c-text-3 opacity-25" />
          </div>
        </div>
      </div>

      <!-- end -->
      <div v-else-if="name === 'end'" class="h-full w-full grid place-items-center">
        <span class="text-sm font-medium tracking-[0.25em] text-white/85">END</span>
      </div>

      <!-- fact -->
      <div v-else-if="name === 'fact'" class="h-full w-full grid place-items-center p-5">
        <div class="flex flex-col items-center gap-2">
          <span class="text-3xl font-bold leading-none text-primary">100%</span>
          <div class="h-2 w-28 rounded-sm bg-$vp-c-text-3 opacity-35" />
          <div class="h-1.5 w-20 rounded-sm bg-$vp-c-text-3 opacity-25" />
        </div>
      </div>

      <!-- full -->
      <div v-else-if="name === 'full'" class="h-full w-full p-1">
        <div class="h-full w-full rounded border border-dashed border-primary/50 bg-primary/10 flex flex-col justify-between p-2">
          <div class="h-3 w-1/2 rounded-sm bg-primary/60" />
          <div class="flex flex-col gap-1.5">
            <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
            <div class="h-2 w-5/6 rounded-sm bg-$vp-c-text-3 opacity-30" />
            <div class="h-2 w-3/4 rounded-sm bg-$vp-c-text-3 opacity-30" />
          </div>
          <div class="h-2 w-1/3 rounded-sm bg-primary/40 self-end" />
        </div>
      </div>

      <!-- image-left -->
      <div v-else-if="name === 'image-left'" class="grid grid-cols-2 h-full w-full">
        <div class="h-full w-full bg-primary/15 border-r border-$vp-c-divider grid place-items-center">
          <svg class="w-9 h-9 text-primary/70" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <circle cx="8.5" cy="9.5" r="1.5" fill="currentColor" stroke="none" />
            <path d="M21 16l-5-5-4 4-2-2-7 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>
        <div class="h-full w-full flex flex-col gap-2 p-4">
          <div class="h-3 w-3/4 rounded-sm bg-primary/70" />
          <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-5/6 rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-2/3 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
      </div>

      <!-- image-right -->
      <div v-else-if="name === 'image-right'" class="grid grid-cols-2 h-full w-full">
        <div class="h-full w-full flex flex-col gap-2 p-4">
          <div class="h-3 w-3/4 rounded-sm bg-primary/70" />
          <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-5/6 rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-2/3 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
        <div class="h-full w-full bg-primary/15 border-l border-$vp-c-divider grid place-items-center">
          <svg class="w-9 h-9 text-primary/70" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <circle cx="8.5" cy="9.5" r="1.5" fill="currentColor" stroke="none" />
            <path d="M21 16l-5-5-4 4-2-2-7 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>
      </div>

      <!-- image -->
      <div v-else-if="name === 'image'" class="h-full w-full bg-primary/15 grid place-items-center">
        <svg class="w-12 h-12 text-primary/70" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="8.5" cy="9.5" r="1.5" fill="currentColor" stroke="none" />
          <path d="M21 16l-5-5-4 4-2-2-7 7" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>

      <!-- iframe-left -->
      <div v-else-if="name === 'iframe-left'" class="grid grid-cols-2 h-full w-full">
        <div class="h-full w-full border-r border-$vp-c-divider flex flex-col bg-$vp-c-bg">
          <div class="flex items-center gap-1 px-2 py-1.5 border-b border-$vp-c-divider bg-$vp-c-bg-soft">
            <span class="h-1.5 w-1.5 rounded-full bg-$vp-c-text-3 opacity-40" />
            <span class="h-1.5 w-1.5 rounded-full bg-$vp-c-text-3 opacity-40" />
            <span class="h-1.5 w-1.5 rounded-full bg-$vp-c-text-3 opacity-40" />
            <div class="ml-1 h-2 flex-1 rounded-sm bg-$vp-c-text-3 opacity-20" />
          </div>
          <div class="flex-1 grid place-items-center p-2">
            <div class="w-full h-full rounded bg-primary/10 border border-primary/25 grid place-items-center">
              <span class="text-[10px] font-mono text-primary">iframe</span>
            </div>
          </div>
        </div>
        <div class="h-full w-full flex flex-col gap-2 p-4">
          <div class="h-3 w-3/4 rounded-sm bg-primary/70" />
          <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-5/6 rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-2/3 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
      </div>

      <!-- iframe-right -->
      <div v-else-if="name === 'iframe-right'" class="grid grid-cols-2 h-full w-full">
        <div class="h-full w-full flex flex-col gap-2 p-4">
          <div class="h-3 w-3/4 rounded-sm bg-primary/70" />
          <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-5/6 rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-2/3 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
        <div class="h-full w-full border-l border-$vp-c-divider flex flex-col bg-$vp-c-bg">
          <div class="flex items-center gap-1 px-2 py-1.5 border-b border-$vp-c-divider bg-$vp-c-bg-soft">
            <span class="h-1.5 w-1.5 rounded-full bg-$vp-c-text-3 opacity-40" />
            <span class="h-1.5 w-1.5 rounded-full bg-$vp-c-text-3 opacity-40" />
            <span class="h-1.5 w-1.5 rounded-full bg-$vp-c-text-3 opacity-40" />
            <div class="ml-1 h-2 flex-1 rounded-sm bg-$vp-c-text-3 opacity-20" />
          </div>
          <div class="flex-1 grid place-items-center p-2">
            <div class="w-full h-full rounded bg-primary/10 border border-primary/25 grid place-items-center">
              <span class="text-[10px] font-mono text-primary">iframe</span>
            </div>
          </div>
        </div>
      </div>

      <!-- iframe -->
      <div v-else-if="name === 'iframe'" class="h-full w-full flex flex-col bg-$vp-c-bg">
        <div class="flex items-center gap-1.5 px-2.5 py-1.5 border-b border-$vp-c-divider bg-$vp-c-bg-soft">
          <span class="h-2 w-2 rounded-full bg-$vp-c-text-3 opacity-40" />
          <span class="h-2 w-2 rounded-full bg-$vp-c-text-3 opacity-40" />
          <span class="h-2 w-2 rounded-full bg-$vp-c-text-3 opacity-40" />
          <div class="ml-1.5 h-2.5 w-2/3 rounded-sm bg-$vp-c-text-3 opacity-20" />
        </div>
        <div class="flex-1 grid place-items-center p-3">
          <div class="w-full h-full rounded bg-primary/10 border border-primary/25 grid place-items-center">
            <span class="text-xs font-mono text-primary">https://...</span>
          </div>
        </div>
      </div>

      <!-- intro -->
      <div v-else-if="name === 'intro'" class="h-full w-full flex flex-col justify-center p-6">
        <div class="h-4 w-3/5 rounded-sm bg-primary/80 mb-2" />
        <div class="h-2 w-4/5 rounded-sm bg-$vp-c-text-3 opacity-35 mb-1.5" />
        <div class="h-2 w-2/3 rounded-sm bg-$vp-c-text-3 opacity-25" />
        <div class="mt-5 flex items-center gap-2">
          <div class="h-3.5 w-3.5 rounded-full bg-primary/40" />
          <div class="h-2 w-16 rounded-sm bg-$vp-c-text-3 opacity-35" />
        </div>
      </div>

      <!-- none -->
      <div v-else-if="name === 'none'" class="h-full w-full flex flex-col items-start justify-start p-1.5">
        <span class="text-[10px] font-mono text-$vp-c-text-3 opacity-70 leading-tight">Unstyled content</span>
        <div class="mt-1 h-1.5 w-1/2 bg-$vp-c-text-3 opacity-25" />
        <div class="mt-1 h-1.5 w-1/3 bg-$vp-c-text-3 opacity-25" />
      </div>

      <!-- quote -->
      <div v-else-if="name === 'quote'" class="h-full w-full flex flex-col justify-center px-7 py-5">
        <div class="text-3xl leading-none font-serif text-primary/70 mb-1">
          “
        </div>
        <div class="h-2.5 w-5/6 rounded-sm bg-$vp-c-text-1 opacity-60 mb-1.5" />
        <div class="h-2.5 w-2/3 rounded-sm bg-$vp-c-text-1 opacity-60 mb-3" />
        <div class="h-1.5 w-20 rounded-sm bg-primary/60" />
      </div>

      <!-- section -->
      <div v-else-if="name === 'section'" class="h-full w-full flex flex-col justify-center items-start px-6">
        <div class="h-1 w-8 rounded-full bg-primary mb-2" />
        <div class="h-4 w-2/3 rounded-sm bg-$vp-c-text-1 opacity-75" />
      </div>

      <!-- statement -->
      <div v-else-if="name === 'statement'" class="h-full w-full grid place-items-center p-6">
        <div class="flex flex-col items-center gap-2 w-4/5">
          <div class="h-4 w-full rounded-sm bg-primary/80" />
          <div class="h-4 w-3/4 rounded-sm bg-primary/80" />
        </div>
      </div>

      <!-- two-cols -->
      <div v-else-if="name === 'two-cols'" class="grid grid-cols-2 gap-3 h-full w-full p-4">
        <div class="flex flex-col gap-2 pr-1 border-r border-dashed border-$vp-c-divider">
          <div class="h-3 w-3/5 rounded-sm bg-primary/70" />
          <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-5/6 rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-4/5 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
        <div class="flex flex-col gap-2 pl-1">
          <div class="h-3 w-3/5 rounded-sm bg-primary/70" />
          <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-4/5 rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-5/6 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
      </div>

      <!-- two-cols-header -->
      <div v-else-if="name === 'two-cols-header'" class="grid grid-cols-2 grid-rows-[auto_1fr] gap-2.5 h-full w-full p-4">
        <div class="col-span-2 pb-2 border-b border-dashed border-$vp-c-divider flex flex-col gap-1.5">
          <div class="h-3 w-2/5 rounded-sm bg-primary/80" />
          <div class="h-1.5 w-3/4 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
        <div class="flex flex-col gap-1.5 pr-1 border-r border-dashed border-$vp-c-divider">
          <div class="h-2.5 w-1/2 rounded-sm bg-primary/60" />
          <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-4/5 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
        <div class="flex flex-col gap-1.5 pl-1">
          <div class="h-2.5 w-1/2 rounded-sm bg-primary/60" />
          <div class="h-2 w-full rounded-sm bg-$vp-c-text-3 opacity-30" />
          <div class="h-2 w-4/5 rounded-sm bg-$vp-c-text-3 opacity-30" />
        </div>
      </div>
    </div>
  </figure>
</template>
