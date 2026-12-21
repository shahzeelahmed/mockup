<script setup>
import { computed } from 'vue'

const props = defineProps({ label: String, note: String, variant: Object, variants: Array })

const referencePattern = /^(current|original|reference|today|before)\b/i

const isReference = (item) => referencePattern.test(item?.label ?? '') || referencePattern.test(String(item?.key ?? ''))

const number = computed(() => {
  if (!props.variant || isReference(props.variant)) return null

  const fromKey = String(props.variant.key ?? '').match(/^v(\d+)$/)

  if (fromKey) return Number(fromKey[1])

  const position = (props.variants ?? []).filter((item) => !isReference(item)).indexOf(props.variant)

  return position === -1 ? null : position + 1
})

const title = computed(() => (number.value ? (props.label ?? '').replace(/^V?\d+\s*[·.:-]\s*/, '') : props.label))
</script>

<template>
  <figcaption class="flex w-0 min-w-full items-start gap-6">
    <div class="flex min-w-0 max-w-4xl items-start gap-3">
      <span v-if="number" class="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-4 bg-surface-gray-3 px-1.5 text-sm-semibold tabular-nums text-ink-gray-8">{{ number }}</span>

      <div class="flex min-w-0 flex-col gap-1" :class="number && 'pt-0.5'">
        <span class="text-base-semibold text-ink-gray-8">{{ title }}</span>
        <p v-if="note" class="text-p-sm text-ink-gray-6">{{ note }}</p>
      </div>
    </div>

    <div v-if="$slots.default" class="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
      <slot />
    </div>
  </figcaption>
</template>
