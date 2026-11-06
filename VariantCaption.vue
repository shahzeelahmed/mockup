<script setup>
defineProps({ label: String, note: String })
</script>

<template>
  <figcaption class="flex w-0 min-w-full items-start gap-6">
    <div class="flex min-w-0 max-w-4xl flex-col gap-1">
      <span class="text-base-semibold text-ink-gray-8">{{ label }}</span>
      <p v-if="note" class="text-p-sm text-ink-gray-6">{{ note }}</p>
    </div>

    <div v-if="$slots.default" class="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
      <slot />
    </div>
  </figcaption>
</template>
