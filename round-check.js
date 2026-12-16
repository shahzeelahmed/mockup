import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { auditUrl } from './audit.js'
import { lintFiles, roundFiles } from './lint-design.js'

const gatedStatuses = new Set(['selected', 'implemented'])

export const isGatedStatus = (status) => gatedStatuses.has(status)

const matchesSelection = (label, selected) => {
  const wanted = selected.trim().toLowerCase()

  return !wanted || label.toLowerCase().includes(wanted) || label.split(' ')[0] === wanted
}

const findingKey = (title) => title.replace(/\d+(?:\.\d+)?/g, '#').toLowerCase()

export const blockingFindings = (results, metadata) => {
  const accepted = new Set((metadata.accepted ?? []).map(findingKey))

  return results
    .filter((result) => !result.isReference && matchesSelection(result.label, metadata.selectedVariant ?? ''))
    .flatMap((result) => result.audit.findings.filter((finding) => finding.priority <= 2 && !accepted.has(findingKey(finding.title))).map((finding) => ({ variant: result.label, ...finding })))
}

export const checkRound = async (root, slug, metadata) => {
  const baseUrl = process.env.MOCKUP_URL ?? 'http://127.0.0.1:4818'
  const url = `${baseUrl}/mockups/live/${slug}/`

  if (!(await fetch(baseUrl).then((response) => response.ok).catch(() => false))) throw new Error(`Start the mockup server first (bun dev). Nothing answers at ${baseUrl}`)

  const lint = await lintFiles(await roundFiles(join(root, 'mockups', slug)))
  const { results, measurements } = await auditUrl(url, { out: join(tmpdir(), `round-check-${slug}`), variants: true })
  const blocking = blockingFindings(results, metadata)

  return { lint, blocking, measurements, checked: results.filter((result) => !result.isReference && matchesSelection(result.label, metadata.selectedVariant ?? '')).map((result) => result.label) }
}

export const printCheck = ({ lint, blocking, measurements, checked }) => {
  const lines = [
    `Checked: ${checked.join(', ') || 'no variants'}`,
    ...blocking.map((finding) => `BLOCK P${finding.priority} ${finding.variant}: ${finding.title}. ${finding.measure}`),
    ...lint.map((issue) => `lint P${issue.priority} ${issue.path}:${issue.line} ${issue.rule}`),
    blocking.length ? `${blocking.length} open P1/P2 findings. Fix them, or accept one on purpose: bun manage.js accept <slug> "<finding title>"` : 'Passes: no open P1/P2 findings',
    `Every measurement: ${measurements}`,
  ]

  console.log(lines.join('\n'))
}
