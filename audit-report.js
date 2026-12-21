import { basename, dirname } from 'node:path'
import { evidenceLines, formReview } from './audit-review.js'
import { contrastIssues } from './audit-rules.js'

const hex = (color) => `#${color.slice(0, 3).map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`

const inkOf = (text) => text.classes.match(/(?:^|\s)(text-ink-[\w-]+)/)?.[1] ?? hex(text.color)

const sizeOf = (text) => text.classes.match(/(?:^|\s)(text-(?:p-)?(?:2xs|xs|sm|base|md|lg|xl|2xl|3xl|4xl)(?:-\w+)?)(?=\s|$)/)?.[1] ?? `${text.fontSize}px`

const samples = (items, count = 10) => {
  const unique = [...new Set(items.map((item) => item.text ?? item.label))]
  const shown = unique.slice(0, count).map((value) => `"${value}"`).join(', ')

  return unique.length > count ? `${shown} +${unique.length - count}` : shown
}

const groupBy = (items, key) => {
  const groups = new Map()

  for (const item of items) {
    const name = key(item)

    if (!groups.has(name)) groups.set(name, [])

    groups.get(name).push(item)
  }

  return [...groups]
}

const contrastLines = (views) =>
  views
    .flatMap((view) => {
      const low = contrastIssues(view, true)
      const groups = groupBy(low, (text) => `${text.disabled ? 'disabled ' : ''}${inkOf(text)} on ${hex(text.background)} ${text.ratio.toFixed(2)}:1`)

      return [`${view.name}:`, ...groups.map(([key, items]) => `  ${key} x${items.length}: ${samples(items)}`)]
    })

const typeLines = (view) => groupBy(view.texts, (text) => `${sizeOf(text)} ${text.fontSize}/${text.fontWeight}/${text.leading} ${inkOf(text)}`).map(([key, items]) => `  ${key} x${items.length}: ${samples(items, 6)}`)

const boxLines = (view) =>
  view.boxes
    .filter((item) => !item.nested)
    .map((item) => `  ${Math.round(item.box.width)}x${Math.round(item.box.height)} at ${Math.round(item.box.x)},${Math.round(item.box.y)} padding ${item.padding.join('/')}: "${item.label}"`)

const controlLines = (view) =>
  view.controls
    .filter((control) => control.box.width < 44 || control.box.height < 44)
    .map((control) => `  ${Math.round(control.box.width)}x${Math.round(control.box.height)}${control.disabled ? ' disabled' : ''} ${control.tag}: "${control.label}"`)

const groupLines = (rows) =>
  groupBy(rows, (row) => row.line).map(([line, items]) => `${items.map((item) => item.id).join(',')} ${line}`)

export const findingLines = (entries) =>
  groupLines(entries.toSorted((first, second) => first.finding.priority - second.finding.priority).map(({ id, finding }) => ({
    id,
    line: `P${finding.priority} ${finding.check} | ${finding.title}. ${finding.measure}`,
  })))

const reviewLines = (views) => {
  const actions = views.map((view) => {
    const primary = view.controls.filter((item) => item.solid && !item.disabled)
    const labels = primary.map((item) => item.label)
    const duplicates = view.controls.filter((item) => !item.solid && !item.disabled && labels.includes(item.label))
    const repeated = duplicates.length ? ` · also appears elsewhere: ${samples(duplicates)}` : ''

    return { id: view.name, line: `Enabled solid actions (${primary.length}) ${labels.join(', ')}${repeated}`.trimEnd() }
  })
  const money = views.flatMap((view) => view.texts.filter((item) => /\p{Sc}\s*\d/u.test(item.text)))
  const forms = views.flatMap((view) => formReview(view).map((line) => ({ id: view.name, line })))
  const lines = [...groupLines(actions), ...groupLines(forms)]

  if (money.length) lines.push(`Reconcile amounts, tax, periods and formatting · ${samples(money, 5)}`)

  return lines
}

export const compactSummary = (results, measurements) => {
  const rows = results.map(({ audit, file, label, isReference }) => ({
    id: basename(file, '.json').replace('audit-v', 'F'),
    label: isReference ? `${label} (reference)` : label,
    audit,
  }))
  const simulation = rows[0].audit.capture?.simulation
  const verdicts = rows.map(({ id, audit }) => ({ id, line: audit.checks.map((check) => check.verdict).join(' ') }))
  const findings = rows.flatMap(({ id, audit }) => audit.findings.map((finding, index) => ({ id: `${id}#${index + 1}`, finding })))

  return [
    `Views ${results[0].views.map((view) => view.name).join(', ')}`,
    ...rows.filter((row) => row.label).map((row) => `${row.id} · ${row.label}`),
    rows[0].audit.checks.map((check) => check.name).join(' '),
    ...groupLines(verdicts),
    ...findingLines(findings),
    ...(simulation?.tool ? ['Sweep · ' + simulation.cases.length + ' states, ' + simulation.cases.flatMap(row => row.tests).length + ' fixed checks · sweep.json'] : simulation ? [simulation.gap || 'Simulated separately · ' + simulation.cases.length + ' cases, ' + simulation.cases.filter(row => row.gap).length + ' incomplete · simulation.json'] : []),
    ...results.flatMap((result) => result.views.flatMap((view) => evidenceLines(view).map((line) => view.name + ' · ' + line))),
    ...(results.length === 1 ? reviewLines(results[0].views) : []),
    'Review hierarchy, copy, keyboard flow, loading, empty and error states. Verify totals and charts where relevant.',
    'Before publication run bun manage.js review <reviewed.json> <draft.json> [...] with all current drafts for this page. Resolve every candidate. See review.md.',
    `${dirname(measurements)}/  ${rows.length === 1 ? basename(results[0].file) : 'F1#2 = audit-v1.json finding 2'} · review.md · measurements.json · PNGs`,
  ].join('\n')
}

export const printSummary = ({ label, isReference, audit, views, file }, measurements) => {
  const desktop = views.find((view) => view.width > 600) ?? views[0]
  const phone = views.find((view) => view.width < 600) ?? views[0]
  const heading = label ? [`== ${label}${isReference ? ' (reference, not gated)' : ''}`] : []
  const details = [
    'Contrast under the minimum, by ink:',
    ...contrastLines(views),
    '',
    `Type in use at ${desktop.name} (class px/weight/leading ink):`,
    ...typeLines(desktop),
    '',
    `Top-level boxes at ${desktop.name}:`,
    ...boxLines(desktop),
    '',
    `Controls under 44px at ${phone.name}:`,
    ...controlLines(phone),
  ]
  const lines = [
    ...heading,
    ...audit.checks.map((check) => `${check.verdict.toUpperCase().padEnd(5)} ${check.name}: ${check.measure}`),
    '',
    ...audit.findings.map((item, index) => `P${item.priority} #${index + 1} ${item.title}. ${item.measure}`),
    '',
    ...details,
    ...reviewLines(views),
    '',
    `Review: ${dirname(file)}/review.md`,
    `Draft: ${file}`,
    `Every measurement: ${measurements}`,
    '',
  ]

  console.log(lines.join('\n'))
}
