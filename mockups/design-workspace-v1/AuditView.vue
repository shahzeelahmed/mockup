<template>
  <article class="audit-view">
    <div class="flex items-center justify-between">
      <Button class="audit-back" variant="ghost" icon-left="lucide-arrow-left" label="Audits" @click="$emit('back')" />
      <Button v-if="hasPreview(audit)" icon-left="lucide-flask-conical" label="Live preview" variant="outline" @click="$emit('simulate')" />
    </div>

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

    <section v-if="!hasPreview(audit) && markedScreens.length" class="audit-section">
      <div class="audit-section-header">
        <h3 class="text-xl-semibold text-ink-gray-8">Screens</h3>
        <span class="text-sm text-ink-gray-6">Hover a marker to read the finding</span>
      </div>

      <div class="audit-screens">
        <figure v-for="screen in markedScreens" :key="screen.image">
          <div class="audit-shot">
            <img :src="screenUrl(screen)" :alt="screen.caption" loading="lazy" />

            <AuditMarker
              v-for="marker in screen.markers"
              :key="marker.finding"
              :finding="findingAt(marker)"
              :number="marker.finding"
              :position="{ left: marker.x + '%', top: marker.y + '%' }"
              @select="showFinding(marker.finding)"
            />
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
              <div class="flex flex-wrap items-center gap-2">
                <p class="text-base-medium text-ink-gray-9">{{ finding.title }}</p>
                <FindingBadges :finding="finding" />
              </div>
              <p v-if="finding.measure" class="text-p-sm text-ink-gray-7">{{ finding.measure }}</p>
              <p v-if="finding.fix" class="text-p-sm text-ink-gray-8"><span class="text-ink-gray-6">Fix </span>{{ finding.fix }}</p>
              <Button v-if="finding.preview" class="self-start" label="Replay finding" variant="outline" icon-left="lucide-play" @click="$emit('simulate', finding.number)" />
            </div>
          </li>
        </ol>
      </div>
    </section>

    <section v-if="audit.checks.length" class="audit-section">
      <div class="audit-section-header">
        <h3 class="text-xl-semibold text-ink-gray-8">Checklist</h3>
        <span class="text-sm text-ink-gray-6">Click a check to see what went wrong</span>
      </div>

      <AuditChecks :checks="audit.checks" :findings="findings" @simulate="$emit('simulate', $event)" />
    </section>

    <section v-if="audit.method || audit.notChecked" class="audit-section">
      <h3 class="text-xl-semibold text-ink-gray-8">Method</h3>
      <p v-if="audit.method" class="text-p-base text-ink-gray-7">{{ audit.method }}</p>
      <p v-if="audit.notChecked" class="text-p-sm text-ink-gray-6">Not checked: {{ audit.notChecked }}</p>
    </section>
  </article>
</template>

<script setup>
import { hasPreview } from '../../audit/scenarios.js'
import AuditChecks from './AuditChecks.vue'
import AuditMarker from './AuditMarker.vue'
import FindingBadges from './FindingBadges.vue'
import { scrollToSection } from './motion'
import { Button, TabButtons } from 'frappe-ui'
import { computed, nextTick, ref } from 'vue'

const props = defineProps({ audit: { type: Object, required: true } })

defineEmits(['back', 'simulate'])

const priorityNames = { 1: 'Wrong or risky', 2: 'Spec and polish', 3: 'Clean-up' }
const priority = ref('all')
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

const findingAt = (marker) => findings.value[marker.finding - 1]

const screenUrl = (screen) => `/audits/${encodeURIComponent(props.audit.slug)}/${encodeURIComponent(screen.image)}`

const showFinding = async (number) => {
  priority.value = 'all'
  activeFinding.value = number

  await nextTick()

  scrollToSection(document.getElementById(`finding-${number}`), 'center')
}
</script>
