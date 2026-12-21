const typeScale = new Set([11, 12, 13, 14, 15, 16, 17, 18, 20, 24])
const namedWeights = new Set([420, 500, 600, 700])

const luminance = (color) => {
  const [red, green, blue] = color.slice(0, 3).map((channel) => {
    const value = channel / 255

    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

const rawContrast = (foreground, background) => {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((first, second) => second - first)

  return (light + 0.05) / (dark + 0.05)
}

export const contrastRatio = (foreground, background) => Math.round(rawContrast(foreground, background) * 100) / 100

const isLarge = (text) => text.fontSize >= 24 || (text.fontSize >= 18.66 && text.fontWeight >= 700)

const quote = (items, pick = (item) => item.text ?? item.label) => [...new Set(items.map(pick))].slice(0, 3).map((value) => `"${value}"`).join(', ')

const finding = (priority, check, title, measure, fix, view, element) => ({ priority, check, title, measure, fix, view, element })

const verdict = (fail, mixed) => (fail ? 'fail' : mixed ? 'mixed' : 'pass')

export const contrastIssues = (view, includeDisabled = false) =>
  view.texts
    .filter((text) => includeDisabled || !text.disabled)
    .map((text) => ({ ...text, ratio: rawContrast(text.color, text.background) }))
    .filter((text) => text.ratio < (isLarge(text) ? 3 : 4.5))
    .sort((first, second) => first.ratio - second.ratio)

const contrastCheck = (view) => {
  const issues = contrastIssues(view)
  const total = view.texts.filter((text) => !text.disabled).length
  const lowest = issues[0]?.ratio ?? 21
  const rounded = lowest.toFixed(2)
  const ratio = ['3.00', '4.50'].includes(rounded) ? lowest.toFixed(4) : rounded
  const findings = issues.length
    ? [finding(lowest < 3 ? 1 : 2, 'Contrast', `${issues.length} text nodes under 4.5:1 in ${view.theme}`, `Lowest ${ratio}:1 on ${quote(issues.filter((issue) => issue.ratio === lowest))}.`, 'Use ink-gray-6 or darker for labels. Check 4.5:1 for regular text and 3:1 for large text.', view.name, issues[0])]
    : []

  return {
    check: { name: 'Contrast', verdict: verdict(issues.length / Math.max(total, 1) >= 0.1 || lowest < 3, issues.length), measure: `${issues.length} of ${total} text nodes below the minimum.` },
    findings,
    summary: issues.length ? { value: `${ratio}:1`, label: 'Lowest text contrast' } : null,
  }
}

const typographyCheck = (view) => {
  const oversized = view.texts.filter((text) => text.fontSize > 24)
  const offScale = view.texts.filter((text) => !typeScale.has(Math.round(text.fontSize)))
  const offWeight = view.texts.filter((text) => !namedWeights.has(text.fontWeight))
  const tightWraps = view.texts.filter((text) => text.lines > 1 && text.leading < 1.3)
  const sizes = [...new Set(view.texts.map((text) => Math.round(text.fontSize)))].sort((first, second) => first - second)
  const findings = [
    oversized.length && finding(2, 'Typography', 'Text above the 24px cap', `${quote(oversized)} at ${Math.max(...oversized.map((text) => text.fontSize))}px.`, 'Use text-4xl (24px) or smaller.', view.name, oversized[0]),
    tightWraps.length && finding(2, 'Typography', 'Wrapping text on the 1.15 scale', `${tightWraps.length} nodes wrap at leading ${tightWraps[0].leading}: ${quote(tightWraps)}.`, 'Use the text-p-* class for anything that wraps.', view.name, tightWraps[0]),
    offScale.length && finding(3, 'Typography', 'Sizes off the type scale', `${[...new Set(offScale.map((text) => text.fontSize))].join(', ')}px on ${quote(offScale)}.`, 'Use a named size from 2xs to 4xl.', view.name, offScale[0]),
    offWeight.length && finding(3, 'Typography', 'Weights outside the named classes', `${[...new Set(offWeight.map((text) => text.fontWeight))].join(', ')} on ${quote(offWeight)}.`, 'Use the named weight class, such as text-base-medium.', view.name, offWeight[0]),
  ].filter(Boolean)

  return {
    check: { name: 'Typography', verdict: verdict(oversized.length || tightWraps.length >= 3, findings.length), measure: `Sizes ${sizes.join(', ')}px. ${tightWraps.length} wrapping nodes on 1.15 leading, ${offScale.length} off the scale.` },
    findings,
  }
}

const fitCheck = (view) => {
  const sideways = view.scrollWidth > view.viewport.width + 1
  const targets = view.width < 600 ? view.controls.filter((control) => !control.disabled) : []
  const size = ({ box }) => Math.min(box.width, box.height)
  const small = targets.filter((control) => size(control) < 44).sort((a, b) => size(a) - size(b))
  const [smallest] = small
  const [spill] = view.cellOverflows ?? []
  const [partial] = view.settled === false ? [] : view.initial?.partialActions ?? []
  const shortEnd = (view.scrollEnds ?? []).find((space) => space < 40)
  const findings = [
    sideways && finding(1, 'Fit', `Sideways scroll at ${view.width}px`, `The page is ${view.scrollWidth}px wide in a ${view.viewport.width}px viewport.`, 'Let the widest row wrap or stack below 768px.', view.name, null),
    small.length && finding(2, 'Fit', `Touch targets under 44px at ${view.width}px`, `${small.length} of ${targets.length} controls, smallest is "${smallest.label}" at ${smallest.box.width}×${smallest.box.height}px.`, 'Check the full clickable area including the label. Use h-11 for phone rows and enlarge small icon buttons.', view.name, smallest),
    spill && finding(2, 'Fit', `Text crosses a grid column at ${view.width}px`, `"${spill.label}" extends ${spill.overlap}px into the adjacent cell.`, 'Give the label more room or stack the grid before the columns collide.', view.name, spill),
    partial && finding(3, 'Fit', 'Action partly visible on entry', `"${partial.label}" shows ${partial.visible}px of its ${partial.height}px height.`, 'Check whether the action is easy to find. If it is the main action, keep it fully visible at this height.', view.name, partial),
    view.clipped.length && finding(2, 'Fit', `Clipped text at ${view.width}px`, `${view.clipped.length} nodes cut off: ${quote(view.clipped)}.`, 'Let the text wrap or shorten it.', view.name, view.clipped[0]),
    shortEnd !== undefined && finding(3, 'Fit', `Scroll area ends ${shortEnd}px below the last content`, `${shortEnd}px between the last element and the end of the scroll area.`, 'End scroll areas with pb-10 or more.', view.name, null),
  ].filter(Boolean)
  const truncated = (view.truncated ?? []).filter((item) => !item.navigation)

  if (truncated.length) {
    const first = truncated[0]

    findings.push(finding(3, 'Fit', `Ellipsis at ${view.width}px`, `"${first.label}" needs ${first.needed}px in ${first.available}px. Shortened labels · ${truncated.length}.`, 'Check whether the missing text identifies the item. Let important names wrap or expose the full label.', view.name, first))
  }

  const reached = targets.length - small.length
  const targetMeasure = targets.length ? ` ${reached} of ${targets.length} targets reach 44px.` : ''

  return {
    check: { name: 'Fit', verdict: verdict(sideways || small.length > targets.length / 2, findings.length), measure: `${sideways ? 'Sideways scroll' : 'No sideways scroll'}.${targetMeasure} ${view.clipped.length} clipped.` },
    findings,
    summary: targets.length ? { value: `${reached} of ${targets.length}`, label: `Targets at 44px, ${view.width}px` } : null,
  }
}

const overlaps = (first, second, axis) => (axis === 'x' ? Math.min(first.x + first.width, second.x + second.width) - Math.max(first.x, second.x) > 8 : Math.min(first.y + first.height, second.y + second.height) - Math.max(first.y, second.y) > 8)

export const siblingGaps = (boxes) => {
  const gaps = []

  for (const current of boxes) {
    const below = boxes.filter((other) => other.y >= current.y + current.height && overlaps(current, other, 'x')).map((other) => other.y - current.y - current.height)
    const right = boxes.filter((other) => other.x >= current.x + current.width && overlaps(current, other, 'y')).map((other) => other.x - current.x - current.width)

    for (const values of [below, right]) if (values.length && Math.min(...values) <= 64) gaps.push(Math.round(Math.min(...values)))
  }

  return gaps
}

const spacingCheck = (view) => {
  const outer = view.boxes.filter((item) => !item.nested)
  const gaps = siblingGaps(outer.map((item) => item.box))
  const values = [...new Set(gaps)].sort((first, second) => first - second).filter((value, index, all) => index === 0 || value - all[index - 1] > 1)
  const crowded = view.crowded ?? []
  const findings = []

  if (values.length > 1) findings.push(finding(values.length > 2 ? 2 : 3, 'Spacing', 'Uneven gaps between cards', `Gaps of ${values.join(', ')}px between sibling boxes.`, 'Use one gap token between siblings.', view.name, null))

  if (crowded.length) {
    const closest = crowded.reduce((first, second) => first.gap < second.gap ? first : second)

    findings.push(finding(closest.gap < 0 ? 2 : 3, 'Spacing', 'Wrapped text near a row edge', `${crowded.length} labels with under 4px clearance. Minimum ${closest.gap}px on "${closest.label}".`, 'Check dividers and let rows grow with vertical padding.', view.name, closest))
  }

  const measure = values.length ? `Gaps between ${outer.length} boxes: ${values.join(', ')}px.` : 'No sibling boxes to compare.'

  return {
    check: { name: 'Spacing', verdict: verdict(findings.some((item) => item.priority === 2), findings.length), measure: `${measure} ${crowded.length} tight labels.` },
    findings,
  }
}

export const nearMisses = (texts) => {
  const counts = new Map()

  for (const text of texts) counts.set(text.left, (counts.get(text.left) ?? 0) + 1)

  const lefts = [...counts].filter(([, count]) => count >= 2).map(([left]) => left).sort((first, second) => first - second)

  return lefts.slice(1).flatMap((left, index) => (left - lefts[index] >= 2 && left - lefts[index] <= 4 ? [[lefts[index], left]] : []))
}

const alignmentCheck = (view) => {
  const numbers = view.texts.filter((text) => /\d/.test(text.text) && /^[^a-z]*\d[\d,.:%\s]*[^a-z]*$/i.test(text.text) && !text.tabular)
  const misses = nearMisses(view.texts.filter((text) => !text.navigation && !/^[\p{Sc}\d.,%\s]+[kmb]?$/iu.test(text.text)))
  const findings = [
    numbers.length && finding(3, 'Alignment', 'Numbers without tabular figures', `${numbers.length} numeric nodes: ${quote(numbers)}.`, 'Add tabular-nums to numbers that line up or change.', view.name, numbers[0]),
    misses.length && finding(3, 'Alignment', 'Left edges a few px apart', `Text starts at ${misses.map((pair) => pair.join(' and ')).join('; ')}px.`, 'Put the rows on the same padding.', view.name, view.texts.find((text) => text.left === misses[0][1])),
  ].filter(Boolean)

  return {
    check: { name: 'Alignment', verdict: verdict(false, findings.length), measure: `${numbers.length} numbers without tabular-nums. ${misses.length} near-miss left edges.` },
    findings,
  }
}

const repetitionCheck = (view) => {
  const outer = view.boxes.filter((item) => !item.nested)
  const seen = new Map()

  for (const text of view.texts.filter((item) => !item.navigation && item.text.length >= 12)) seen.set(text.text, [...(seen.get(text.text) ?? []), text])

  const repeated = [...seen.values()].filter((items) => items.length > 1)
  const findings = [
    view.dashed?.length && finding(2, 'Repetition', 'Dashed or dotted borders', `${view.dashed.length} elements: ${quote(view.dashed)}.`, 'Use a solid hairline or a stock Button; no dashed borders.', view.name, view.dashed[0]),
    outer.length >= 5 && finding(2, 'Repetition', `${outer.length} top-level boxes to review`, `Top-level bordered or filled boxes: ${quote(outer)}.`, 'Check for duplicated jobs and competing emphasis before combining sections.', view.name, outer[0]),
    repeated.length && finding(3, 'Repetition', 'The same text more than once', repeated.slice(0, 3).map((items) => `"${items[0].text}" ${items.length} times`).join(', ') + '.', 'Say it once, where it matters most.', view.name, repeated[0][1]),
  ].filter(Boolean)

  return {
    check: { name: 'Repetition', verdict: verdict(outer.length >= 7, findings.length), measure: `${outer.length} top-level boxes, ${view.boxes.length} in all. ${repeated.length} repeated ${repeated.length === 1 ? 'string' : 'strings'}.` },
    findings,
    summary: { value: String(outer.length), label: 'Top-level boxes' },
  }
}

const formCheck = (view) => {
  const { inputs = [], groups = [], brokenReferences = [], placeholders = [] } = view
  const findings = []
  const unlabelled = inputs.filter((item) => !item.named)
  const faint = placeholders.filter((item) => !item.disabled && rawContrast(item.color, item.background) < (isLarge(item) ? 3 : 4.5))

  if (unlabelled.length) {
    findings.push(finding(2, 'Forms', 'Fields without a linked label', `${unlabelled.length} fields have no label element, aria-label or resolved aria-labelledby. Check ${quote(unlabelled)}.`, 'Keep a visible label beside each field and link it to the control.', view.name, unlabelled[0]))
  }

  if (faint.length) {
    const first = faint[0]
    const ratio = contrastRatio(first.color, first.background)

    findings.push(finding(2, 'Forms', 'Low placeholder contrast', `"${first.label}" placeholder measures ${ratio}:1 in ${view.theme}. Affected fields · ${faint.length}.`, 'Increase placeholder contrast against the input surface. Keep essential instructions outside the field.', view.name, first))
  }

  if (brokenReferences.length) {
    const first = brokenReferences[0]

    findings.push(finding(2, 'Forms', 'Missing label or description target', `"${first.label}" references a missing element through ${first.missing.join(', ')}. Affected controls · ${brokenReferences.length}.`, 'Use IDs that exist in this state. Remove references when hiding conditional hints.', view.name, first))
  }

  for (const group of groups) {
    if (!group.multiple && group.selected.length > 1) {
      findings.push(finding(2, 'Forms', 'Multiple selections in a single-choice group', `"${group.label}" exposes ${group.selected.length} selected options · ${group.selected.join(', ')}.`, 'Expose one selected option and synchronize it with the visible selection.', view.name, group))
    }

    if (group.custom && group.tabStops > 1) {
      findings.push(finding(2, 'Forms', 'Multiple Tab stops in a choice group', `"${group.label}" has ${group.tabStops} enabled ${group.role} items with nonnegative tabindex. Verify Tab and arrow navigation.`, 'Keep one item in the Tab order and use arrow keys to move inside the group.', view.name, group))
    }
  }

  return {
    check: { name: 'Forms', verdict: verdict(findings.length, false), measure: `${inputs.length} fields, ${groups.length} choice groups, ${faint.length} low-contrast placeholders, ${brokenReferences.length} broken references.` },
    findings,
  }
}

const accessibilityCheck = (view) => {
  const { unnamed = [], missingAlt = [], reversedDescriptions = [] } = view
  const outline = view.outline
  const noTitle = outline?.levels.length && !outline.levels.includes(1)
  const looping = view.settled === false ? [] : view.looping ?? []
  const findings = [
    view.settled === false && finding(3, 'Accessibility', 'Unfinished capture', 'A loading indicator remained. Motion was not assessed.', 'Verify connectivity and the intended state, then rerun with --wait and a settled element.', view.name, null),
    unnamed.length && finding(2, 'Accessibility', 'Controls without an accessible name', `${unnamed.length} controls: ${quote(unnamed)}.`, 'Give each control a visible label or an accessible name.', view.name, unnamed[0]),
    noTitle && finding(3, 'Accessibility', 'No level-one heading', `The page exposes heading levels ${[...new Set(outline.levels)].join(', ')}.${outline.main ? '' : ' No main landmark was found.'}`, 'Expose the page title as an h1 and group the primary content in a main landmark.', view.name, null),
    reversedDescriptions.length && finding(2, 'Accessibility', 'Description lists start with a value', `A dd precedes the first dt for ${quote(reversedDescriptions)}. Affected groups · ${reversedDescriptions.length}.`, 'Place each dt before its dd in the same group. Use CSS for visual ordering.', view.name, reversedDescriptions[0]),
    missingAlt.length && finding(2, 'Accessibility', 'Images missing alternative text', `${missingAlt.length} images: ${quote(missingAlt)}.`, 'Describe meaningful images. Use empty alt text for decoration.', view.name, missingAlt[0]),
    looping.length && finding(3, 'Accessibility', 'Animation continues under reduced motion', `${looping.length} loops: ${quote(looping)}.`, 'Stop nonessential loops when reduced motion is requested.', view.name, looping[0]),
  ].filter(Boolean)

  return {
    check: { name: 'Accessibility', verdict: verdict(unnamed.length || missingAlt.length || reversedDescriptions.length, findings.length), measure: `${unnamed.length} unnamed controls, ${missingAlt.length} images without alt, ${reversedDescriptions.length} reversed description groups, ${view.settled === false ? 'motion unverified' : looping.length + ' reduced-motion loops'}.` },
    findings,
  }
}

const markerFor = (item, view) => {
  if (!item?.element?.box) return null

  const { box, viewport } = item.element

  if (viewport) {
    return {
      x: (box.x + box.width / 2) / view.viewport.width * 100,
      y: (box.y + box.height / 2) / view.viewport.height * 100,
    }
  }

  const origin = view.origin ?? { x: 0, y: 0 }

  return {
    x: Math.min(98, Math.max(2, ((box.x - origin.x + box.width + 14) / view.page.width) * 100)),
    y: Math.min(98, Math.max(2, ((box.y - origin.y + box.height / 2) / view.page.height) * 100)),
  }
}

const checkViews = (views, run, byRule) => {
  const results = views.map(run)
  const verdicts = results.map((result) => result.check.verdict)
  const measures = new Map()
  const findings = new Map()

  for (const [index, { check, findings: items }] of results.entries()) {
    measures.set(check.measure, [...(measures.get(check.measure) ?? []), views[index].name])

    for (const item of items) {
      const key = byRule ? ruleFor(item) : JSON.stringify([item.priority, item.title, item.measure])

      if (!findings.has(key)) findings.set(key, { ...item, occurrences: [] })

      findings.get(key).priority = Math.min(findings.get(key).priority, item.priority)

      findings.get(key).occurrences.push(item)
    }
  }

  const measure = [...measures].map(([value, names]) => `${names.join(', ')} · ${value}`).join(' ')
  const check = { name: results[0].check.name, verdict: verdict(verdicts.includes('fail'), verdicts.includes('mixed')), measure }
  const summaries = results.map((result) => result.summary).filter(Boolean)
  const summary = run === contrastCheck ? summaries.sort((a, b) => parseFloat(a.value) - parseFloat(b.value))[0] : summaries[0]

  return { check, summary, findings: [...findings.values()] }
}

const designRules = [spacingCheck, typographyCheck, contrastCheck, alignmentCheck, fitCheck, repetitionCheck]

export const designChecklist = (view) => designRules.map((rule) => {
  const { check, findings } = rule(view)

  return { ...check, issues: findings.map(({ title, measure }) => ({ title, measure })) }
})

export const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
export const ruleFor = ({ check, title }) => slug(check) + '/' + slug(title.replace(/\b\d+(?:px)?\b/g, ''))

export const buildAudit = (views, details, locate) => {
  const rules = [...designRules, accessibilityCheck, formCheck]
  const results = rules.map((rule) => checkViews(views, rule, Boolean(locate)))
  const findings = results.flatMap((result) => result.findings).sort((first, second) => first.priority - second.priority)
  const screenFor = (view, viewport) => ({
    image: viewport ? view.viewportImage : view.image,
    caption: viewport ? view.caption + ' · On entry' : view.caption,
    markers: findings.flatMap(({ occurrences }, index) => {
      const item = occurrences.find((entry) => entry.view === view.name && Boolean(entry.element?.viewport) === viewport)
      const marker = markerFor(item, view)

      return marker ? [{ finding: index + 1, x: marker.x, y: marker.y }] : []
    }),
  })
  const screens = views.map((view) => screenFor(view, false))

  for (const view of views) {
    if (!view.viewportImage) continue

    const initial = screenFor(view, true)

    if (initial.markers.length) screens.push(initial)
  }

  return {
    ...details,
    summary: results.map((result) => result.summary).filter(Boolean),
    findings: findings.map(({ priority, check, title, measure, fix, occurrences }) => {
      const measures = Map.groupBy(occurrences, (item) => item.measure)
      const scope = occurrences.length < views.length ? ` [${occurrences.map((item) => item.view).join(', ')}]` : ''
      const grouped = [...measures].map(([text, items]) => `${text} (${items.map((item) => item.view).join(', ')})`).join(' ')

      return { priority, check, title, measure: measures.size > 1 ? grouped : measure + scope, fix, ...(locate && { rule: ruleFor({ check, title }), preview: locate(occurrences[0]) }) }
    }),
    checks: results.map(({ check, findings: items }) => ({ ...check, findings: items.map((item) => findings.indexOf(item) + 1).sort((a, b) => a - b) })),
    screens,
  }
}
