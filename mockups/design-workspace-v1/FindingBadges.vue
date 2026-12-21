<script setup>
import { computed } from 'vue'
import { Badge } from 'frappe-ui'

const props = defineProps({ finding: { type: Object, required: true } })
const categories = new Set(['spacing', 'typography', 'contrast', 'alignment', 'fit', 'repetition'])
const labels = computed(() => {
  const check = props.finding.check?.trim()
  const category = categories.has(check?.toLowerCase()) ? 'ui-design: ' + check.toLowerCase() : check

  return [...new Set([category, ...(props.finding.tags || [])].filter(Boolean))]
})
</script>

<template>
  <span v-if="labels.length" class="finding-badges inline-flex flex-wrap items-center gap-1">
    <Badge v-for="label in labels" :key="label" :label="label" size="sm" />
  </span>
</template>
