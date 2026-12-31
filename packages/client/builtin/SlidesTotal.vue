<script setup lang="ts">
import { computed } from 'vue'
import { useSlideContext } from '../context'

const { $nav } = useSlideContext()
const total = computed(() => $nav.value.slides.filter(route => !route.meta.slide?.frontmatter.excludeFromTotal).length)
</script>

<template>
  <span>{{ total }}</span>
</template>
