<script setup>
import { computed } from 'vue'
import { Button, HoverCard } from 'frappe-ui'
import { ruleFor } from '../../audit-rules.js'
import { iconOf, issuesOf, verdicts } from './checks'

const props = defineProps({ results: Object, measuring: Boolean, findings: { type: Array, default: () => [] } })

const emit = defineEmits(['pick'])

const checks = computed(() => props.results?.checks ?? [])
const passed = computed(() => checks.value.filter((check) => check.verdict === 'pass').length)
const score = computed(() => checks.value.length ? passed.value + '/' + checks.value.length : '')
const status = computed(() => {
  if (!props.results) return 'Measuring the preview…'

  if (!props.results.checks) return 'Measurements unavailable. Restart the preview to try again.'

  return props.measuring ? 'Updating…' : ''
})

const hasRules = computed(() => props.findings.some((row) => row.rule))
const withoutTheme = (rule) => rule?.replace(/-in-(dark|light)$/, '')

const linesOf = (check) => {
  const issues = issuesOf(check)

  if (!issues.length) return [{ text: check.measure }]

  return issues.map((issue) => {
    const rule = withoutTheme(ruleFor({ check: check.name, title: issue.title }))

    return {
      text: issue.isShort ? issue.title + ': ' + issue.items.map((item) => item.label).join(', ') : issue.title,
      rows: props.findings.filter((row) => hasRules.value ? withoutTheme(row.rule) === rule : row.check === check.name),
    }
  })
}
</script>

<template>
  <HoverCard side="bottom" align="end" :offset="8" :collision-padding="16" :hover-delay="120" :leave-delay="200">
    <template #trigger>
      <Button variant="ghost" icon-left="lucide-list-checks" :aria-label="score ? 'Checklist, ' + passed + ' of ' + checks.length + ' pass' : 'Checklist'">
        Checklist
        <template v-if="score" #suffix>
          <span class="text-sm tabular-nums text-ink-gray-6">{{ score }}</span>
        </template>
      </Button>
    </template>

    <section class="live-checklist" aria-label="Checklist">
      <p v-if="status" class="live-checklist-status text-sm text-ink-gray-6" role="status">{{ status }}</p>

      <ul v-if="checks.length">
        <li v-for="check in checks" :key="check.name" class="live-check">
          <span class="size-4 text-ink-gray-6" :class="iconOf(check)" aria-hidden="true" />
          <span class="text-base-medium text-ink-gray-8">{{ check.name }}</span>
          <span class="flex items-center gap-1.5 text-sm text-ink-gray-7">
            <span class="size-2 rounded-full" :class="verdicts[check.verdict].dot" />
            {{ verdicts[check.verdict].label }}
          </span>
          <p v-for="line in linesOf(check)" :key="line.text" class="live-check-line text-p-sm" :class="line.rows ? 'text-ink-gray-7' : 'text-ink-gray-6'">
            {{ line.text }}
            <button
              v-for="row in line.rows"
              :key="row.n"
              class="audit-number"
              :class="'tone-' + row.priority"
              :aria-label="'Finding ' + row.n + ': ' + row.title"
              :title="row.title"
              @click="emit('pick', row)"
            >{{ row.n }}</button>
            <span v-if="line.rows && !line.rows.length" class="text-ink-gray-6">· Not in the report</span>
          </p>
        </li>
      </ul>
    </section>
  </HoverCard>
</template>

<style scoped>
.live-checklist { width: min(400px, calc(100vw - 32px)); max-height: min(560px, calc(100dvh - 160px)); overflow: auto; padding: 4px 0; }
.live-checklist ul { list-style: none; margin: 0; padding: 0; }
.live-checklist-status { padding: 12px 16px; }
.live-check { display: grid; grid-template-columns: 16px minmax(0, 1fr) 64px; align-items: center; column-gap: 10px; row-gap: 2px; padding: 10px 16px; }
.live-check + .live-check { border-top: 1px solid var(--outline-gray-1); }
.live-check-line { grid-column: 2 / 4; }
.live-check-line .audit-number { width: 20px; height: 20px; margin-left: 4px; vertical-align: 1px; }
</style>
