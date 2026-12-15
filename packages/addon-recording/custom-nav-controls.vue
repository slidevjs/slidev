<script setup lang="ts">
import { useNav } from '@slidev/client'
import VerticalDivider from '@slidev/client/internals/VerticalDivider.vue'
import { breakpoints } from '@slidev/client/state/index.ts'
import RecordingControls from './client/RecordingControls.vue'

const { isEmbedded, isPresenter } = useNav()
const md = breakpoints.smaller('md')
</script>

<template>
  <template v-if="!isEmbedded && !isPresenter && !md">
    <VerticalDivider class="lt-sm:hidden" />
    <RecordingControls />
  </template>
</template>
