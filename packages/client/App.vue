<script setup lang="ts">
import { watchEffect } from 'vue'
import { themeVars } from './env'
import OptionalDepPrompt from './internals/OptionalDepPrompt.vue'
import setupRoot from './setup/root'

setupRoot()

watchEffect(() => {
  for (const [key, value] of Object.entries(themeVars.value))
    document.body.style.setProperty(key, value.toString())
})
</script>

<template>
  <RouterView />
  <OptionalDepPrompt v-if="__DEV__" />
</template>
