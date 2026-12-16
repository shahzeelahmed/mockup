import { contrastRatio } from './audit-rules.js'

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

  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item])

  return [...groups].sort((first, second) => second[1].length - first[1].length)
}

const withRatio = (view) => view.texts.map((text) => ({ ...text, ratio: contrastRatio(text.color, text.background) }))

const contrastLines = (views) =>
  views
    .filter((view) => view.width > 600)
    .flatMap((view) => {
      const low = withRatio(view).filter((text) => text.ratio < (text.fontSize >= 24 || (text.fontSize >= 18.66 && text.fontWeight >= 700) ? 3 : 4.5))
      const groups = groupBy(low, (text) => `${text.disabled ? 'disabled ' : ''}${inkOf(text)} on ${hex(text.background)} ${text.ratio}:1`)

      return [`${view.theme}:`, ...groups.map(([key, items]) => `  ${key} x${items.length}: ${samples(items)}`)]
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

export const printSummary = ({ label, isReference, audit, views, file }, measurements, compact) => {
  const desktop = views.find((view) => view.width > 600) ?? views[0]
  const phone = views.find((view) => view.width < 600) ?? views[0]
  const heading = label ? [`== ${label}${isReference ? ' (reference, not gated)' : ''}`] : []
  const details = compact
    ? ['Contrast under the minimum, by ink:', ...contrastLines(views)]
    : [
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
    '',
    `Draft: ${file}`,
    `Every measurement: ${measurements}`,
    '',
  ]

  console.log(lines.join('\n'))
}
