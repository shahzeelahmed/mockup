import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { findingLines } from '../audit/report.js'
import { auditUrl, selectVariants } from '../audit.js'
import { lintFiles, roundFiles } from '../lint-design.js'

const gatedStatuses = new Set(['selected', 'implemented'])

export const isGatedStatus = (status) => gatedStatuses.has(status)

const findingKey = (title) => title.replace(/\d+(?:\.\d+)?/g, '#').toLowerCase()

export const blockingFindings = (results, metadata) => {
  const accepted = new Set((metadata.accepted ?? []).map(findingKey))
  const candidates = selectVariants(results, metadata.selectedVariant).filter((result) => !result.isReference)

  if (!candidates.length) throw new Error('No designs checked. Select a non-reference variant.')

  return candidates.flatMap((result) => result.audit.findings
    .filter((finding) => finding.priority <= 2 && !accepted.has(findingKey(finding.title)))
    .map((finding) => ({ variant: result.label, number: result.number, ...finding })))
}

export const checkRound = async (root, slug, metadata) => {
  const baseUrl = process.env.MOCKUP_URL ?? 'http://127.0.0.1:4818'
  const url = `${baseUrl}/mockups/live/${slug}/`

  if (!(await fetch(baseUrl).then((response) => response.ok).catch(() => false))) throw new Error(`Start the mockup server first (bun dev). Nothing answers at ${baseUrl}`)

  const lint = await lintFiles(await roundFiles(join(root, 'mockups', slug)))
  const out = await mkdtemp(join(tmpdir(), `round-check-${slug}-`))
  const { results, measurements } = await auditUrl(url, { out, variants: true, variant: metadata.selectedVariant || undefined })
  const blocking = blockingFindings(results, metadata)

  return { lint, blocking, measurements, checked: results.filter((result) => !result.isReference).map((result) => result.label) }
}

export const printCheck = ({ lint, blocking, measurements, checked }) => {
  const lines = [
    `Checked: ${checked.join(' · ')}`,
    ...findingLines(blocking.map((finding) => ({ id: `V${finding.number}`, finding }))),
    ...lint.map((issue) => `lint P${issue.priority} ${issue.path}:${issue.line} ${issue.rule}`),
    blocking.length ? `${blocking.length} open P1/P2 findings. Fix them, or accept one on purpose: bun manage.js accept <slug> "<finding title>"` : 'Passes: no open P1/P2 findings',
    `Review ${join(dirname(measurements), 'summary.txt')} and review.md beside it.`,
  ]

  console.log(lines.join('\n'))
}
