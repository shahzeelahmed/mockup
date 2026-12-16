<template>
  <article class="audit-view">
    <Button class="audit-back" variant="ghost" icon-left="lucide-arrow-left" label="Audits" @click="$emit('back')" />

    <header class="audit-header">
      <p class="text-sm text-ink-gray-6">{{ meta }}</p>
      <h2 class="text-3xl-semibold text-ink-gray-9">{{ audit.title }}</h2>
      <p v-if="audit.source" class="text-sm text-ink-gray-6">{{ audit.source }}</p>

      <div class="audit-spread">
        <div class="audit-spread-bar">
          <span v-for="group in groups" :key="group.priority" :class="`tone-${group.priority}`" :style="{ flexGrow: group.findings.length }" />
        </div>

        <p class="audit-spread-legend">
          <span v-for="group in groups" :key="group.priority" class="text-sm text-ink-gray-6"><span class="audit-dot" :class="`tone-${group.priority}`" />{{ group.findings.length }} {{ group.name }}</span>
        </p>
      </div>
    </header>

    <dl v-if="audit.summary.length" class="audit-summary">
      <div v-for="cell in audit.summary" :key="cell.label">
        <dt class="text-sm text-ink-gray-6">{{ cell.label }}</dt>
        <dd class="text-2xl-semibold text-ink-gray-9">{{ cell.value }}</dd>
      </div>
    </dl>

    <section v-if="audit.checks.length" class="audit-section">
      <div class="audit-section-header">
        <h3 class="text-xl-semibold text-ink-gray-8">Checks</h3>
        <span class="text-sm text-ink-gray-6">Click a check to see what went wrong</span>
      </div>

      <ul class="audit-checks">
        <li v-for="check in audit.checks" :key="check.name">
          <button class="audit-check" :aria-expanded="openCheck === check.name" @click="toggleCheck(check.name)">
            <span class="audit-check-head">
              <span class="audit-check-icon"><span class="size-4" :class="checkIcons[check.name.toLowerCase()] || 'lucide-list-checks'" aria-hidden="true" /></span>
              <span class="text-base-medium text-ink-gray-8">{{ check.name }}</span>
              <span class="audit-check-count text-sm text-ink-gray-6">{{ check.findings.length || '' }}</span>
              <Badge :label="verdictLabels[check.verdict]" :theme="verdictThemes[check.verdict]" />
            </span>

            <span class="text-p-sm text-ink-gray-7">{{ check.measure }}</span>
          </button>
        </li>
      </ul>

      <div class="audit-check-panel" :class="{ open: selectedCheck }">
        <div>
          <ol v-if="selectedFindings.length" class="audit-findings">
            <li v-for="finding in selectedFindings" :key="finding.number">
              <span class="audit-number" :class="`tone-${finding.priority}`">{{ finding.number }}</span>

              <div class="audit-finding-body">
                <p class="text-base-medium text-ink-gray-9">{{ finding.title }}</p>
                <p v-if="finding.measure" class="text-p-sm text-ink-gray-7">{{ finding.measure }}</p>
                <p v-if="finding.fix" class="text-p-sm text-ink-gray-8"><span class="text-ink-gray-6">Fix </span>{{ finding.fix }}</p>
              </div>
            </li>
          </ol>

          <p v-else-if="selectedCheck" class="audit-check-empty text-base text-ink-gray-6">{{ selectedCheck.verdict === 'pass' ? `${selectedCheck.name} passed. Nothing went wrong.` : 'No separate finding. The measurement above is the issue.' }}</p>
        </div>
      </div>
    </section>

    <section v-if="markedScreens.length" class="audit-section">
      <div class="audit-section-header">
        <h3 class="text-xl-semibold text-ink-gray-8">Screens</h3>
        <span class="text-sm text-ink-gray-6">Hover a marker to read the finding</span>
      </div>

      <div class="audit-screens">
        <figure v-for="screen in markedScreens" :key="screen.image">
          <div class="audit-shot">
            <img :src="screenUrl(screen)" :alt="screen.caption" loading="lazy" />

            <HoverCard v-for="(marker, index) in screen.markers" :key="marker.finding" side="top" align="center" :offset="8" :hover-delay="80" :leave-delay="120">
              <template #trigger>
                <button
                  class="audit-marker"
                  :class="`tone-${findingAt(marker).priority}`"
                  :style="{ left: `${marker.x}%`, top: `${marker.y}%`, animationDelay: `${index * 40}ms` }"
                  :aria-label="`Finding ${marker.finding}: ${findingAt(marker).title}`"
                  @click="showFinding(marker.finding)"
                >
                  {{ marker.finding }}
                </button>
              </template>

              <div class="audit-hovercard">
                <p class="audit-hovercard-meta text-sm text-ink-gray-6"><span class="audit-dot" :class="`tone-${findingAt(marker).priority}`" />{{ priorityNames[findingAt(marker).priority] }}</p>
                <p class="text-base-medium text-ink-gray-9">{{ findingAt(marker).title }}</p>
                <p v-if="findingAt(marker).measure" class="text-p-sm text-ink-gray-7">{{ findingAt(marker).measure }}</p>
                <p v-if="findingAt(marker).fix" class="text-p-sm text-ink-gray-8"><span class="text-ink-gray-6">Fix </span>{{ findingAt(marker).fix }}</p>
              </div>
            </HoverCard>
          </div>

          <figcaption class="text-sm text-ink-gray-6">{{ screen.caption }}</figcaption>
        </figure>
      </div>
    </section>

    <section class="audit-section">
      <div class="audit-section-header">
        <h3 class="text-xl-semibold text-ink-gray-8">Findings</h3>
        <span class="text-base text-ink-gray-6">{{ findings.length }}</span>
        <TabButtons v-model="priority" class="ml-auto" :options="priorityOptions" />
      </div>

      <div v-for="group in visibleGroups" :key="group.priority" class="audit-group">
        <h4 class="audit-group-header text-base-semibold text-ink-gray-8"><span class="audit-dot" :class="`tone-${group.priority}`" />{{ group.name }}<span class="text-base text-ink-gray-6">{{ group.findings.length }}</span></h4>

        <ol class="audit-findings">
          <li v-for="finding in group.findings" :id="`finding-${finding.number}`" :key="finding.number" :class="{ active: activeFinding === finding.number }">
            <span class="audit-number" :class="`tone-${finding.priority}`">{{ finding.number }}</span>

            <div class="audit-finding-body">
              <p class="text-base-medium text-ink-gray-9">{{ finding.title }}</p>
              <p v-if="finding.measure" class="text-p-sm text-ink-gray-7">{{ finding.measure }}</p>
              <p v-if="finding.fix" class="text-p-sm text-ink-gray-8"><span class="text-ink-gray-6">Fix </span>{{ finding.fix }}</p>
            </div>
          </li>
        </ol>
      </div>
    </section>

    <section v-if="audit.method || audit.notChecked" class="audit-section">
      <h3 class="text-xl-semibold text-ink-gray-8">Method</h3>
      <p v-if="audit.method" class="text-p-base text-ink-gray-7">{{ audit.method }}</p>
      <p v-if="audit.notChecked" class="text-p-sm text-ink-gray-6">Not checked: {{ audit.notChecked }}</p>
    </section>
  </article>
</template>

<script setup>
import { Badge, Button, HoverCard, TabButtons } from 'frappe-ui'
import { computed, nextTick, ref } from 'vue'

const props = defineProps({ audit: { type: Object, required: true } })

defineEmits(['back'])

const priorityNames = { 1: 'Wrong or risky', 2: 'Spec and polish', 3: 'Clean-up' }
const verdictLabels = { pass: 'Pass', mixed: 'Mixed', fail: 'Fail' }
const verdictThemes = { pass: 'green', mixed: 'amber', fail: 'red' }

const checkIcons = {
  spacing: 'lucide-ruler-dimension-line',
  typography: 'lucide-type',
  contrast: 'lucide-contrast',
  alignment: 'lucide-align-start-vertical',
  fit: 'lucide-smartphone',
  repetition: 'lucide-copy',
}

const priority = ref('all')
const openCheck = ref(null)
const activeFinding = ref(null)

const findings = computed(() => props.audit.findings.map((finding, index) => ({ ...finding, number: index + 1 })))

const groups = computed(() =>
  [1, 2, 3]
    .map((value) => ({ priority: value, name: priorityNames[value], findings: findings.value.filter((finding) => finding.priority === value) }))
    .filter((group) => group.findings.length),
)

const visibleGroups = computed(() => (priority.value === 'all' ? groups.value : groups.value.filter((group) => String(group.priority) === priority.value)))

const priorityOptions = computed(() => [{ label: 'All', value: 'all' }, ...groups.value.map((group) => ({ label: `P${group.priority}`, value: String(group.priority) }))])

const meta = computed(() => [props.audit.app, props.audit.target, props.audit.date].filter(Boolean).join(' · '))

const markedScreens = computed(() => props.audit.screens.filter((screen) => screen.markers.length))

const selectedCheck = computed(() => props.audit.checks.find((check) => check.name === openCheck.value))

const selectedFindings = computed(() => (selectedCheck.value?.findings || []).map((number) => findings.value[number - 1]))

const toggleCheck = (name) => {
  openCheck.value = openCheck.value === name ? null : name
}

const findingAt = (marker) => findings.value[marker.finding - 1]

const screenUrl = (screen) => `/audits/${encodeURIComponent(props.audit.slug)}/${encodeURIComponent(screen.image)}`

const showFinding = async (number) => {
  priority.value = 'all'
  activeFinding.value = number

  await nextTick()

  document.getElementById(`finding-${number}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
</script>
