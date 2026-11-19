<script setup lang="ts">
import { useHead } from '@unhead/vue'
import { slidesTitle } from '../env'

useHead({ title: `Clicker - ${slidesTitle}` })
</script>

<template>
  <div class="h-full w-full flex items-center justify-center p-4 select-none">
    <h1 class="text-xl font-bold">
      Clicker Mode (Placeholder)
    </h1>
  </div>
</template>
