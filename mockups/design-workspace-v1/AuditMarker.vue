<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { HoverCard } from 'frappe-ui'
import FindingDetails from './FindingDetails.vue'
import FindingBadges from './FindingBadges.vue'
import { enterMarker } from './motion'

const props = defineProps({
  finding: { type: Object, required: true },
  number: { type: Number, required: true },
  position: Object,
  context: String,
  selected: Boolean,
  others: { type: Array, default: () => [] },
})
const emit = defineEmits(['select', 'highlight', 'pick'])
const card = ref(null)
const trigger = ref(null)
const side = ref('top')
const align = ref('center')
let timer

const enter = () => {
  clearTimeout(timer)
  const button = trigger.value
  const canvas = button?.closest('.sim-canvas')

  if (canvas) {
    const area = canvas.getBoundingClientRect()
    const marker = button.getBoundingClientRect()
    const left = marker.left - area.left
    const right = area.right - marker.right

    side.value = left >= 544 ? 'left' : right >= 544 ? 'right' : 'top'
    align.value = side.value !== 'top' ? 'center' : left > right ? 'end' : 'start'
  }

  emit('highlight', props.number)
}

const leave = () => {
  clearTimeout(timer)
  emit('highlight', null)
  timer = setTimeout(() => card.value?.close(), 140)
}

onMounted(() => enterMarker(trigger.value, props.number))
onUnmounted(() => clearTimeout(timer))

const select = () => {
  clearTimeout(timer)
  card.value?.close()
  emit('highlight', null)
  emit('select')
}

const pick = (row) => {
  clearTimeout(timer)
  card.value?.close()
  emit('highlight', null)
  emit('pick', row)
}

const priorities = { 1: 'Wrong or risky', 2: 'Spec and polish', 3: 'Clean-up' }
const label = computed(() => props.others.length ? `Finding ${props.number} and ${props.others.length} more: ${props.finding.title}` : `Finding ${props.number}: ${props.finding.title}`)
</script>

<template>
  <HoverCard ref="card" :side="side" :align="align" :offset="12" :collision-padding="16" :hover-delay="80" :leave-delay="120">
    <template #trigger>
      <button
        ref="trigger"
        class="audit-marker"
        :class="['tone-' + finding.priority, { 'sim-pin': context, selected }]"
        :style="position"
        :aria-label="label"
        @pointerenter="enter"
        @pointerleave="leave"
        @focus="enter"
        @blur="leave"
        @click="select"
      >{{ number }}<template v-if="others.length">+{{ others.length }}</template></button>
    </template>
    <div class="audit-hovercard" @pointerenter="enter" @pointerleave="leave">
      <div class="audit-hovercard-meta text-sm-medium text-ink-gray-7">
        <span class="audit-dot" :class="'tone-' + finding.priority" />
        P{{ finding.priority }} · {{ priorities[finding.priority] }}
        <FindingBadges :finding="finding" />
      </div>
      <p class="text-xl-semibold text-ink-gray-9 leading-snug">{{ finding.title }}</p>
      <FindingDetails :finding="finding" />
      <p v-if="context" class="border-t border-outline-gray-2 pt-3 text-p-sm text-ink-gray-7">{{ context }}</p>

      <div v-if="others.length" class="flex flex-col gap-1 border-t border-outline-gray-2 pt-3">
        <p class="text-sm text-ink-gray-6">Also here</p>

        <button v-for="row in others" :key="row.n" class="audit-also text-p-sm text-ink-gray-8" @click="pick(row)">
          <span class="audit-number" :class="'tone-' + row.priority">{{ row.n }}</span>
          {{ row.title }}
        </button>
      </div>
    </div>
  </HoverCard>
</template>
