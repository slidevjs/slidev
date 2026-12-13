<template>
  <div class="min-h-full w-full flex flex-wrap content-center items-center justify-center gap-4 p-6 overflow-y-auto md:gap-5">
    <RouterLink to="/" class="page-link">
      <div class="i-carbon:presentation-file" /> Slides
    </RouterLink>
    <RouterLink to="/presenter" class="page-link">
      <div class="i-carbon:user-speaker" /> Presenter
    </RouterLink>
    <RouterLink to="/clicker" class="page-link">
      <div class="i-carbon:touch-1" /> Clicker
    </RouterLink>
    <RouterLink to="/notes" class="page-link">
      <div class="i-carbon:catalog" /> Notes
    </RouterLink>
    <RouterLink to="/overview" class="page-link">
      <div class="i-carbon:list-boxes" /> Overview
    </RouterLink>
  </div>
</template>

<style scoped lang="postcss">
.page-link {
  @apply flex flex-col gap-2 items-center justify-center h-36 w-36 sm:h-40 sm:w-40 rounded-lg bg-gray:10 p4 hover:bg-gray/20;
}

.page-link > :first-child {
  @apply text-2.5em op50;
}
</style>
