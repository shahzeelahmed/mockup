<script setup>
import { computed, ref } from 'vue'
import { Badge, Button } from 'frappe-ui'
import FindingBadges from './FindingBadges.vue'
import { vReveal, vVerdict } from './motion'
import { iconOf, issuesOf, verdicts } from './checks'

const props = defineProps({
  checks: { type: Array, required: true },
  findings: { type: Array, default: () => [] },
})

defineEmits(['simulate'])

const chosen = ref(null)
const related = (check) => (check.findings || []).map((number) => props.findings[number - 1]).filter(Boolean)
const countOf = (check) => (check.findings || check.issues || []).length
const current = computed(() => props.checks.find((check) => check.name === chosen.value) ?? props.checks.find((check) => countOf(check)) ?? props.checks[0])
</script>

<template>
  <div class="audit-checks">
    <ul class="audit-check-list">
      <li v-for="check in checks" :key="check.name">
        <button class="audit-check-item" :aria-current="current === check" @click="chosen = check.name">
          <span class="size-4 text-ink-gray-6" :class="iconOf(check)" aria-hidden="true" />
          <span class="truncate text-base-medium">{{ check.name }}</span>
          <span class="text-sm tabular-nums text-ink-gray-6">{{ countOf(check) || '' }}</span>
          <span v-verdict="check.verdict" class="size-2 rounded-full" :class="verdicts[check.verdict].dot" :aria-label="verdicts[check.verdict].label" role="img" />
        </button>
      </li>
    </ul>

    <section v-if="current" :key="current.name" v-reveal class="audit-check-detail" :aria-label="current.name">
      <header class="flex flex-col gap-1.5">
        <p class="flex items-center gap-3">
          <span class="text-lg-semibold text-ink-gray-9">{{ current.name }}</span>
          <span class="flex items-center gap-1.5 text-sm text-ink-gray-7">
            <span class="size-2 rounded-full" :class="verdicts[current.verdict].dot" />
            {{ verdicts[current.verdict].label }}
          </span>
        </p>

        <p class="text-p-sm text-ink-gray-6">{{ current.measure }}</p>
      </header>

      <ol v-if="related(current).length" class="audit-findings">
        <li v-for="finding in related(current)" :key="finding.number">
          <span class="audit-number" :class="'tone-' + finding.priority">{{ finding.number }}</span>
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

      <ul v-else-if="issuesOf(current).length" class="audit-issues">
        <li v-for="issue in issuesOf(current)" :key="issue.title" class="flex flex-col gap-1.5">
          <p class="text-sm-medium text-ink-gray-8">{{ issue.title }}</p>

          <p v-if="issue.measure" class="text-p-sm text-ink-gray-6">{{ issue.measure }}</p>

          <span v-if="issue.isShort" class="flex flex-wrap gap-1">
            <Badge v-for="item in issue.items" :key="item.text" :label="item.label" />
          </span>

          <ul v-else-if="issue.items.length" class="audit-issue-values">
            <li v-for="item in issue.items" :key="item.text" class="text-p-sm text-ink-gray-7">
              {{ item.text }}
              <span v-if="item.count" class="tabular-nums text-ink-gray-6">×{{ item.count }}</span>
            </li>
          </ul>
        </li>
      </ul>

      <p v-else class="flex items-center gap-2 text-sm text-ink-gray-6">
        <span class="lucide-check size-4 text-ink-gray-4" aria-hidden="true" />
        Nothing to fix
      </p>
    </section>
  </div>
</template>
