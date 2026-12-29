---
editLink: false
footer: false
aside: false
outline: false
sidebar: false
pageClass: all-features-page
---

<script setup lang="ts">
import { useUrlSearchParams } from '@vueuse/core'
import { computed, toRef, ref } from 'vue'
import { withBase } from 'vitepress'
import { data as features } from './index.data'

const query = useUrlSearchParams('hash-params', { removeFalsyValues: true })
const search = toRef(query, 'search') as Ref<string | null>
const tags = toRef(query, 'tags') as Ref<string | null>
const tagsArr = computed({
  get: () => tags.value?.split(',').map(t => t.trim()).filter(Boolean) ?? [],
  set: (val: string[]) => query.tags = val.join(','),
})

const filteredFeatures = computed(() => {
  const s = search.value?.toLowerCase().trim()
  const t = tagsArr.value
  return Object.values(features).filter(feature => {
    const matchSearch = !s ||
      feature.name.toLowerCase().includes(s) ||
      feature.title.toLowerCase().includes(s) ||
      feature.description.toLowerCase().includes(s)

    const matchTags = !t?.length || t.every(tag =>
      feature.tags?.some(featureTag =>
        featureTag.toLowerCase() === tag.toLowerCase()
      )
    )
    return matchSearch && matchTags
  })
})

function resetFilters() {
  query.search = null
  query.tags = null
}

function removeTag(tag: string) {
  tagsArr.value = tagsArr.value.filter(t => t !== tag)
}
</script>

# Features

This is a list of all the individual features that Slidev provides. Each feature can be used independently and is optional.

Heavyweight integrations are shipped as **optional official addons** (`@slidev/addon-*`) and install automatically on demand when your slides use them — see <LinkInline link="features/builtin-addons" />.

You can also read <LinkInline link="guide/" /> to learn the features by topic.

<ClientOnly>
<div flex flex-wrap items-center mt-6 gap-x-6 gap-y-3>
  <div
    flex items-center rounded-md max-w-full
    px3 py2 gap-2 border-2 border-solid border-transparent
    class="w-full sm:w-auto bg-$vp-c-bg-alt focus-within:border-color-$vp-c-brand"
  >
    <div class="i-carbon:search" shrink-0 text-sm op-80 />
    <input
      v-model="search"
      type="search" text-base min-w-0 w-full
      placeholder="Search features..."
    />
  </div>
  <div
    v-if="tagsArr.length"
    flex items-center gap-2
  >
    <div class="i-carbon:tag" shrink-0 text-sm op-80 />
    <div flex flex-wrap items-center gap-1>
      <FeatureTag v-for="tag in tagsArr" :key="tag" :tag removable @remove="removeTag(tag)"/>
    </div>
  </div>
</div>

<FeaturesOverview :features="filteredFeatures" />

<div v-if="filteredFeatures.length === 0" class="w-full mt-6 op-80 flex flex-col items-center">
  No results found
  <button class="block select-button flex-inline gap-1 items-center px-2 py-1 hover:bg-gray-400/10 rounded" @click="resetFilters()">
    <div class="i-carbon:filter-remove" />
    Clear Filters
  </button>
</div>
</ClientOnly>

<style>
.all-features-page .VPDoc > .container > .content {
  max-width: max(72vw, 49rem) !important;
}
</style>

<style>
:root {
  overflow-y: scroll;
}
</style>
