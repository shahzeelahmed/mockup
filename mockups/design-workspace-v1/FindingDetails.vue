<script setup>
import { computed } from 'vue'

const props = defineProps({ finding: Object })

const evidence = computed(() => (props.finding.measure || '')
  .split(/(?<=\.)\s+(?=At \d{3,4}px\b|Simulator(?: only)?[. ·]|Simulated:|Live:|Impact:|Source:)/)
  .map((paragraph) => {
    const viewport = paragraph.match(/^At (\d{3,4}px)\s+/)

    return viewport
      ? { width: viewport[1], text: paragraph.slice(viewport[0].length) }
      : { text: paragraph }
  }))

const isSawNew = computed(() => {
  const saw = props.finding.proof?.saw?.trim()

  return Boolean(saw) && !(props.finding.measure || '').includes(saw)
})

const remedy = computed(() => {
  const [fix, test] = (props.finding.fix || '').split(/\s+Verify:\s+/, 2)

  return { fix, test }
})
</script>

<template>
  <span class="finding-details text-p-base text-ink-gray-8">
    <span v-if="finding.measure" class="grid gap-2">
      <span v-for="(part, index) in evidence" :key="index" :class="{ 'finding-width': part.width }">
        <span v-if="part.width" class="text-ink-gray-9 text-p-base-medium tabular-nums">{{ part.width }}</span>
        <span :class="{ 'finding-sentence': part.width }">{{ part.text }}</span>
      </span>
    </span>
    <span v-if="finding.proof">
      <span class="mb-0.5 block text-sm-medium text-ink-gray-6">How to repeat it</span>
      {{ finding.proof.steps }}
    </span>
    <span v-if="isSawNew">
      <span class="mb-0.5 block text-sm-medium text-ink-gray-6">What the AI saw</span>
      {{ finding.proof.saw }}
    </span>
    <span v-if="remedy.fix">
      <span class="mb-0.5 block text-sm-medium text-ink-gray-6">Fix</span>
      {{ remedy.fix }}
    </span>
    <span v-if="remedy.test">
      <span class="mb-0.5 block text-sm-medium text-ink-gray-6">How to verify</span>
      <span class="finding-sentence">{{ remedy.test }}</span>
    </span>
  </span>
</template>

<style scoped>
.finding-details { display: grid; gap: 14px; line-height: 1.55; overflow-wrap: anywhere; }
.finding-width { display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 12px; }
.finding-sentence { display: block; }
.finding-sentence::first-letter { text-transform: uppercase; }
</style>
