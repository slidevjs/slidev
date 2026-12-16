<script setup lang="ts">
import { useRoute } from 'vitepress'
import VPMenuLink from 'vitepress/dist/client/theme-default/components/VPMenuLink.vue'
import DefaultTheme from 'vitepress/theme'
import { version } from '../../../package.json'
import FeatureTag from './FeatureTag.vue'

const { Layout } = DefaultTheme
const route = useRoute()

function openRelease() {
  window.open(`https://github.com/slidevjs/slidev/releases/tag/v${version}`, '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <Layout>
    <template #nav-bar-title-after>
      <button
        type="button"
        :title="`Release v${version}`"
        :aria-label="`Release v${version}`"
        class="inline-flex shrink-0 items-center"
        @click.prevent.stop="openRelease"
      >
        <Badge class="scale-80 translate-x--1 select-none cursor-pointer hover:opacity-80 transition">
          v{{ version }}
        </Badge>
      </button>
    </template>
    <template #sidebar-nav-after>
      <div flex="~ col gap-2">
        <div v-if="route.data?.frontmatter?.tags" class="bg-$vp-c-bg-soft p4 rounded-lg" flex="~ col gap-2">
          <div font-bold text-sm op75>
            Tags
          </div>
          <div flex="~ wrap gap-2">
            <FeatureTag v-for="tag in route.data.frontmatter.tags" :key="tag" :tag="tag" />
          </div>
        </div>
        <div v-if="route.data?.frontmatter?.since" class="bg-$vp-c-bg-soft px2 pb2 rounded-lg" flex="~ col gap-1">
          <div font-bold text-sm op75 px2 pt4>
            Since
          </div>
          <VPMenuLink
            :item="{
              text: route.data.frontmatter.since,
              link: `https://github.com/slidevjs/slidev/releases/tag/${route.data.frontmatter.since}`,
            }"
          />
        </div>
      </div>
    </template>
  </Layout>
</template>
