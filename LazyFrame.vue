<script>
import { ref } from 'vue'

const typical = ref({ width: 0, height: 0 })
</script>

<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue'

const props = defineProps({
  estimate: { type: Number, default: 900 },
  margin: { type: String, default: '100% 100%' },
})

const root = ref(null)
const shown = ref(navigator.webdriver)
const measured = ref(null)

let observer = null
let resizer = null

const measure = () => {
  const size = { width: root.value.offsetWidth, height: root.value.offsetHeight }

  if (!size.width || !size.height) return

  measured.value = size
  typical.value = size
}

const toggle = ([entry]) => {
  if (entry.isIntersecting) {
    shown.value = true
    return
  }

  if (!shown.value) return

  measure()
  shown.value = false
}

const placeholder = computed(() => {
  const size = measured.value ?? typical.value

  return {
    height: `${size.height || props.estimate}px`,
    width: size.width ? `${size.width}px` : null,
  }
})

onMounted(() => {
  if (navigator.webdriver) return

  observer = new IntersectionObserver(toggle, { rootMargin: props.margin })
  resizer = new ResizeObserver(() => shown.value && measure())
  observer.observe(root.value)
  resizer.observe(root.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  resizer?.disconnect()
})
</script>

<template>
  <div ref="root" :style="shown ? null : placeholder" :data-lazy-placeholder="shown ? null : ''">
    <slot v-if="shown" />
  </div>
</template>
