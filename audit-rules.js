const typeScale = new Set([11, 12, 13, 14, 15, 16, 17, 18, 20, 24])
const namedWeights = new Set([420, 500, 600, 700])

const luminance = (color) => {
  const [red, green, blue] = color.slice(0, 3).map((channel) => {
    const value = channel / 255

    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export const contrastRatio = (foreground, background) => {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((first, second) => second - first)

  return Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100
}

const isLarge = (text) => text.fontSize >= 24 || (text.fontSize >= 18.66 && text.fontWeight >= 700)

const quote = (items, pick = (item) => item.text ?? item.label) => [...new Set(items.map(pick))].slice(0, 3).map((value) => `"${value}"`).join(', ')

const finding = (priority, check, title, measure, fix, view, element) => ({ priority, check, title, measure, fix, view, element })

const verdict = (fail, mixed) => (fail ? 'fail' : mixed ? 'mixed' : 'pass')

export const contrastIssues = (view) =>
  view.texts
    .filter((text) => !text.disabled)
    .map((text) => ({ ...text, ratio: contrastRatio(text.color, text.background) }))
    .filter((text) => text.ratio < (isLarge(text) ? 3 : 4.5))
    .sort((first, second) => first.ratio - second.ratio)

const contrastCheck = (views) => {
  const colourViews = views.filter((view) => view.width > 600)
  const results = colourViews.map((view) => ({ view, issues: contrastIssues(view) }))
  const total = results.reduce((sum, result) => sum + result.view.texts.length, 0)
  const failing = results.reduce((sum, result) => sum + result.issues.length, 0)
  const lowest = Math.min(...results.flatMap((result) => result.issues.map((issue) => issue.ratio)), 21)
  const findings = results
    .filter((result) => result.issues.length)
    .map(({ view, issues }) =>
      finding(lowest < 3 ? 1 : 2, 'Contrast', `${issues.length} text nodes under 4.5:1 in ${view.theme}`, `Lowest ${issues[0].ratio}:1 on ${quote(issues)}.`, 'Move labels to ink-gray-6 and values to ink-gray-7 or darker.', view.name, issues[0]),
    )
  const perView = results.map((result) => `${result.issues.length} in ${result.view.theme}`).join(', ')

  return {
    check: { name: 'Contrast', verdict: verdict(failing / Math.max(total, 1) >= 0.1 || lowest < 3, failing > 0), measure: failing ? `${failing} of ${total} text nodes under 4.5:1 (${perView}). Lowest ${lowest}:1.` : `Every text node reaches 4.5:1 in ${colourViews.map((view) => view.theme).join(' and ')}.` },
    findings,
    summary: failing ? { value: `${lowest}:1`, label: 'Lowest text contrast' } : null,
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
  const small = view.controls.filter((control) => control.box.width < 44 || control.box.height < 44)
  const shortEnd = (view.scrollEnds ?? []).find((space) => space < 40)
  const findings = [
    sideways && finding(1, 'Fit', `Sideways scroll at ${view.width}px`, `The page is ${view.scrollWidth}px wide in a ${view.viewport.width}px viewport.`, 'Let the widest row wrap or stack below 768px.', view.name, null),
    small.length && finding(2, 'Fit', `Touch targets under 44px at ${view.width}px`, `${small.length} of ${view.controls.length} controls, smallest ${Math.min(...small.map((control) => control.box.height))}px high: ${quote(small)}.`, 'Phone rows h-11, header icon buttons size="lg".', view.name, small[0]),
    view.clipped.length && finding(2, 'Fit', `Clipped text at ${view.width}px`, `${view.clipped.length} nodes cut off: ${quote(view.clipped)}.`, 'Let the text wrap or shorten it.', view.name, view.clipped[0]),
    shortEnd !== undefined && finding(3, 'Fit', `Scroll area ends ${shortEnd}px below the last content`, `${shortEnd}px between the last element and the end of the scroll area at ${view.width}px.`, 'End scroll areas with pb-10 or more.', view.name, null),
  ].filter(Boolean)
  const targets = view.controls.length - small.length

  return {
    check: { name: 'Fit', verdict: verdict(sideways || small.length > view.controls.length / 2, findings.length), measure: `${sideways ? 'Sideways scroll' : 'No sideways scroll'} at ${view.width}px. ${targets} of ${view.controls.length} targets reach 44px. ${view.clipped.length} clipped.` },
    findings,
    summary: { value: `${targets} of ${view.controls.length}`, label: `Targets at 44px, ${view.width}px` },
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
  const findings = values.length > 1 ? [finding(values.length > 2 ? 2 : 3, 'Spacing', 'Uneven gaps between cards', `Gaps of ${values.join(', ')}px between sibling boxes.`, 'Use one gap token between siblings.', view.name, null)] : []

  return {
    check: { name: 'Spacing', verdict: verdict(values.length > 2, values.length > 1), measure: values.length ? `Gaps between ${outer.length} boxes: ${values.join(', ')}px at ${view.width}px.` : `No sibling boxes to compare at ${view.width}px.` },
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
  const misses = nearMisses(view.texts)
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

  for (const text of view.texts.filter((item) => item.text.length >= 12)) seen.set(text.text, [...(seen.get(text.text) ?? []), text])

  const repeated = [...seen.values()].filter((items) => items.length > 1)
  const findings = [
    view.dashed?.length && finding(2, 'Repetition', 'Dashed or dotted borders', `${view.dashed.length} elements: ${quote(view.dashed)}.`, 'Use a solid hairline or a stock Button; no dashed borders.', view.name, view.dashed[0]),
    outer.length >= 5 && finding(2, 'Repetition', `${outer.length} boxes of equal weight`, `Top-level bordered or filled boxes: ${quote(outer)}.`, 'One summary block on top, then sections split by headings and hairlines.', view.name, outer[0]),
    repeated.length && finding(3, 'Repetition', 'The same text more than once', repeated.slice(0, 3).map((items) => `"${items[0].text}" ${items.length} times`).join(', ') + '.', 'Say it once, where it matters most.', view.name, repeated[0][1]),
  ].filter(Boolean)

  return {
    check: { name: 'Repetition', verdict: verdict(outer.length >= 7, findings.length), measure: `${outer.length} top-level boxes, ${view.boxes.length} in all. ${repeated.length} repeated strings.` },
    findings,
    summary: { value: String(outer.length), label: 'Top-level boxes' },
  }
}

const markerFor = (item, view) => {
  if (!item?.element?.box) return null

  const { box } = item.element
  const origin = view.origin ?? { x: 0, y: 0 }

  return {
    view,
    x: Math.min(98, Math.max(2, ((box.x - origin.x + box.width + 14) / view.page.width) * 100)),
    y: Math.min(98, Math.max(2, ((box.y - origin.y + box.height / 2) / view.page.height) * 100)),
  }
}

export const buildAudit = (views, details) => {
  const desktop = views.find((view) => view.width > 600) ?? views[0]
  const phone = views.find((view) => view.width < 600)
  const results = [spacingCheck(desktop), typographyCheck(desktop), contrastCheck(views), alignmentCheck(desktop), fitCheck(phone ?? { ...desktop, controls: [] }), repetitionCheck(desktop)]
  const findings = results.flatMap((result) => result.findings).sort((first, second) => first.priority - second.priority)
  const numbered = findings.map((item, index) => ({ ...item, number: index + 1 }))
  const screens = views.map((view) => ({
    image: view.image,
    caption: view.caption,
    markers: numbered
      .filter((item) => item.view === view.name)
      .map((item) => ({ finding: item.number, ...markerFor(item, view) }))
      .filter((marker) => marker.x !== undefined)
      .map(({ view: _view, ...marker }) => marker),
  }))

  return {
    ...details,
    summary: results.map((result) => result.summary).filter(Boolean),
    findings: numbered.map(({ priority, check, title, measure, fix }) => ({ priority, check, title, measure, fix })),
    checks: results.map((result) => ({ ...result.check, findings: numbered.filter((item) => result.findings.some((own) => own.title === item.title && own.view === item.view)).map((item) => item.number) })),
    screens,
  }
}
