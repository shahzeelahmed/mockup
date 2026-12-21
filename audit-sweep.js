import { createHash } from 'node:crypto'
import { join } from 'node:path'

import { measureAccessibility, measurePage } from './audit-page.js'
import { markUnnamedControls } from './audit-evidence.js'
import { profileFor } from './audit-scenarios.js'
import { buildAudit, contrastIssues, ruleFor, slug } from './audit-rules.js'
import { simulatorFile } from './simulator-cache.js'
import { afterEscape, describeOpen, install, isFocusInside, isQuiet, listButtons, listHoverHints, listNumberFields, measureSqueeze, measureTable, listChoices, readAlerts, readField, snapshot } from './sweep-page.js'

const origin = 'https://preview.invalid/'
const money = /\p{Sc}\s*\d[\d,]*(?:\.\d+)?/gu
const trouble = /\b(?:could ?n[o’']t|could not|can ?n[o’']t|can not|unable|failed|error|unavailable|try again|retry|went wrong)\b/i
const zero = /^\p{Sc}\s*0(?:\.0+)?$/u
const value = (text) => Number(text.replace(/[^\d.]/g, ''))
const quote = (items, limit = 4) => {
  const unique = [...new Set(items)]
  const shown = unique.slice(0, limit).map((item) => '"' + item + '"').join(', ')

  return unique.length > limit ? shown + ' and ' + (unique.length - limit) + ' more' : shown
}
const without = (items, others) => {
  const left = [...others]

  return items.filter((item) => {
    const index = left.indexOf(item)

    if (index === -1) return true

    left.splice(index, 1)

    return false
  })
}

const pool = async (items, run, size = 4) => {
  const results = []
  let next = 0
  const work = async () => {
    while (next < items.length) {
      const index = next++

      results[index] = await run(items[index])
    }
  }

  await Promise.all(Array.from({ length: Math.min(size, items.length) }, work))

  return results
}

const withLimit = (work, options) => {
  let timer
  const limit = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The preview stopped responding during ' + JSON.stringify(options) + '.')), 90000)
  })

  return Promise.race([work, limit]).finally(() => clearTimeout(timer))
}

const opener = (browser, html) => async (options, run) => {
  const visit = () => withLimit(visitPage(browser, html, options, run), options)

  try {
    return await visit()
  } catch (error) {
    if (!/page crashed/i.test(error.message)) throw error

    return visit()
  }
}

const visitPage = async (browser, html, options, run) => {
  const { state, width = 1440, height = width < 600 ? 844 : 900, theme = 'dark', fail = null, bump = null, fill = null, status = null, delay = 0 } = options
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' })

  try {
    await context.route('**/*', (route) => route.request().url() === origin
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html.replaceAll('__SCENARIO__', state).replaceAll('__THEME__', theme) })
      : route.abort())
    await context.addInitScript(install, { fail, bump, fill, status, delay })

    const page = await context.newPage()
    const crashes = []

    page.on('pageerror', (error) => crashes.push(error.message))
    page.setDefaultTimeout(5000)

    const settle = async (ignoreRequests = false) => {
      await page.evaluate(() => window.__sweep.touch())
      await page.waitForFunction(isQuiet, ignoreRequests, { timeout: 12000, polling: 50 })
    }

    await page.goto(origin)
    await settle(delay > 0)

    return await run({ page, settle, crashes, theme, width })
  } finally {
    await context.close()
  }
}

export const anchorFor = (boxes, box) => {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const outside = (point, start, size) => Math.max(start - point, 0, point - start - size)
  const ranked = Object.entries(boxes).map(([name, rect]) => {
    const distance = Math.hypot(outside(center.x, rect.x, rect.width), outside(center.y, rect.y, rect.height))

    return { name, score: distance + rect.width * rect.height / 1e7 }
  })

  return ranked.sort((first, second) => first.score - second.score)[0]?.name
}

const measureView = async (page, name, theme, width, scope = null) => {
  const measured = await page.evaluate(measurePage, { scope })

  await markUnnamedControls(page)

  const access = await page.evaluate(measureAccessibility, scope)

  return { ...measured, ...access, name, theme, width, settled: true, looping: [], scrollWidth: measured.page.width }
}

const panelView = async (page, theme, width) => ({ ...await measureView(page, theme + '-' + width, theme, width, '[data-sweep-panel]'), boxes: [], rows: [], crowded: [], scrollEnds: [], outline: null, scrollWidth: width })

const labelOf = (name, labels) => labels?.[name] ?? name.replaceAll('_', ' ').replace(/^(get|list) /, '')
const failedTitle = (name, labels) => `The ${labelOf(name, labels)} can fail to load and nothing says so`
const failedFix = 'Say that this part could not load and offer Retry. Keep zero and empty messages for a successful reply.'

const checkReads = async ({ open, base, home, states, profile }) => {
  const names = base.requests.filter((name) => !name.startsWith('my_'))
  const results = await pool(names, (name) => open({ state: home, fail: [name] }, async ({ page, crashes }) => ({ name, crashes, ...await page.evaluate(snapshot) })))
  const tests = []
  const silent = []

  for (const { name, lines, crashes } of results) {
    const gone = without(base.lines, lines)
    const shown = without(lines, base.lines)
    const told = shown.some((line) => trouble.test(line))
    const isWrong = shown.some((line) => /\d/.test(line)) || gone.some((line) => /\d/.test(line))
    const rule = 'failed-read/' + name

    if (crashes.length) {
      tests.push({ rule, priority: 1, check: 'States', title: `The page breaks when ${name} fails`, measure: crashes[0].slice(0, 200), fix: 'Handle the failed request and keep the rest of the page working.', state: home })
      continue
    }

    if (!gone.length && !shown.length) {
      silent.push(name)
      continue
    }

    const match = states.find((item) => item.lines.join('\n') === lines.join('\n'))
    const zeros = shown.filter((line) => zero.test(line))
    const pass = told && !zeros.length

    tests.push(pass ? { rule, pass } : {
      rule, priority: isWrong ? 1 : 2, check: 'States',
      title: failedTitle(name, profile.requests),
      measure: `${name} returned 500. Missing: ${quote(gone) || 'nothing'}. Shown instead: ${quote(shown) || 'nothing'}. ${told ? 'An error shows, but zero amounts stay on the page.' : 'No error and no way to retry.'}`,
      fix: failedFix,
      state: match?.state ?? home, box: changedBox(match ?? base, shown, gone),
    })
  }

  const bumped = await pool(silent, (name) => open({ state: home, bump: [name] }, async ({ page }) => ({ name, ...await page.evaluate(snapshot) })))
  const hidden = bumped.filter(({ lines }) => !without(lines, base.lines).length).map(({ name }) => name)
  const filled = await pool(hidden.filter((name) => base.shapes?.[name]?.thin), (name) => open({ state: home, fill: [name] }, async ({ page, crashes }) => ({ name, crashes, ...await page.evaluate(snapshot) })))

  for (const { name, lines, crashes } of filled) {
    const sample = without(lines, base.lines)
    const empty = without(base.lines, lines)

    if (!sample.length && !empty.length && !crashes.length) continue

    tests.push({
      rule: 'failed-read/' + name, priority: crashes.length || [...sample, ...empty].some((line) => /\d/.test(line)) ? 1 : 2, check: 'States', title: failedTitle(name, profile.requests),
      measure: `${name} returned 500 and the page still shows ${quote(empty) || 'its default'}, the same as an empty reply. With one item in the reply ${sample.length ? 'it shows ' + quote(sample) + ' instead' : crashes.length ? 'the page throws an error' : quote(empty) + ' goes away'}, so a failed load reads as having none.`,
      fix: failedFix, state: home, box: base.texts.find((text) => text.text === empty[0])?.box,
    })
  }

  const page = base.lines.join('\n')
  const listed = names.map((name) => ({ name, labels: (base.shapes?.[name]?.labels ?? []).filter((label) => page.includes(label)) })).filter((item) => item.labels.length)
  const expired = await pool(listed, (item) => open({ state: home, status: [item.name] }, async ({ page: view }) => ({ ...item, after: await view.evaluate(snapshot), read: await view.evaluate(() => window.__sweep.statusRead) })))

  for (const { name, labels, after, read } of expired) {
    if (!read || after.lines.join('\n') !== page) continue

    tests.push({
      rule: 'status-ignored/' + name, priority: 1, check: 'Content', title: `An expired ${labelOf(name, profile.requests)} looks the same as an active one`,
      measure: `Every status in ${name} was set to "Expired". The page reads the status, yet nothing changed: ${quote(labels, 2)} still shows as before.`,
      fix: 'Show the status, and do not offer an item that is not active as the one in use.', state: home, box: base.texts.find((text) => labels.some((label) => text.text.includes(label)))?.box,
    })
  }

  for (const { name, lines } of bumped) {
    const real = without(lines, base.lines)
    const usual = without(base.lines, lines)

    if (!real.length) continue

    const line = usual[0] ?? real[0]

    tests.push({
      rule: 'failed-read/' + name, priority: 1, check: 'States', title: failedTitle(name, profile.requests),
      measure: `${name} returned 500 and the page still shows ${quote(usual) || 'its default'} with no error. The same place shows ${quote(real)} when the reply holds other numbers, so a failed load cannot be told from a real value.`,
      fix: failedFix, state: home, box: base.texts.find((text) => text.text === line)?.box,
    })
  }

  return tests
}

const changedBox = (state, shown, gone) => {
  const ordered = [...shown, ...gone].toSorted((first, second) => Number(/\p{Sc}/u.test(second)) - Number(/\p{Sc}/u.test(first)) || second.length - first.length)

  return ordered.map((line) => state.texts?.find((item) => item.text === line)?.box).find(Boolean)
}

const checkLoading = async ({ open, base, home }) => {
  const early = await open({ state: home, delay: 6000 }, ({ page }) => page.evaluate(snapshot))
  const zeros = without(early.lines, base.lines).filter((line) => zero.test(line))
  const moved = early.headings.flatMap((heading) => {
    const final = base.headings.find((item) => item.text === heading.text)
    const shift = final ? final.box.y - heading.box.y : 0

    return Math.abs(shift) >= 24 ? [{ ...heading, shift }] : []
  })

  return [
    zeros.length ? { rule: 'loading-zeros', priority: 2, check: 'States', title: 'Zero amounts show while data loads', measure: `${zeros.length} zero amounts before the replies arrive: ${quote(zeros)}.`, fix: 'Show a skeleton until the reply arrives.', state: home } : { rule: 'loading-zeros', pass: true },
    moved.length ? { rule: 'loading-shift', priority: 3, check: 'States', title: 'The page jumps when data arrives', measure: moved.map((item) => `"${item.text}" moves ${item.shift}px`).join(', ') + '.', fix: 'Match skeleton heights to the loaded content. Check whether a late banner causes the move.', state: home, box: moved[0].box } : { rule: 'loading-shift', pass: true },
  ]
}

const panelLabel = (item) => item.button.name + (item.button.card === 'banner' ? ' (banner)' : '')

const readPanel = ({ open, item, fail, bump }) => open({ state: item.state, fail, bump }, async ({ page, settle }) => {
  const target = (await page.evaluate(listButtons)).find((row) => row.name === item.button.name && row.card === item.button.card && !row.disabled)

  if (!target) return null

  await page.locator(`[data-sweep="${target.index}"]`).click()
  await settle()

  const result = await page.evaluate(describeOpen, target.index)

  return result.kind === 'panel' ? result.text.split('\n') : null
})

const checkPanelReads = async ({ open, panels, profile }) => {
  const same = (first, second) => first?.join('\n') === second?.join('\n')
  const plans = panels.filter((item) => !item.unknown?.length).map((item) => ({ item, healthy: item.text.split('\n'), names: item.requests.filter((name) => !name.startsWith('my_')) }))
  const screened = await pool(plans, async (plan) => {
    const [failed, bumped] = await Promise.all([readPanel({ open, item: plan.item, fail: plan.names }), readPanel({ open, item: plan.item, bump: plan.names })])

    return { ...plan, affected: (failed && !same(failed, plan.healthy)) || (bumped && !same(bumped, plan.healthy)) }
  }, 8)
  const jobs = screened.filter((plan) => plan.affected).flatMap(({ names, ...plan }) => names.map((name) => ({ ...plan, name })))
  const faults = new Map()

  await pool(jobs, async ({ item, healthy, name }) => {
    const failed = await readPanel({ open, item, fail: [name] })

    if (!failed) return

    const isQuietFailure = same(failed, healthy)
    const bumped = isQuietFailure ? await readPanel({ open, item, bump: [name] }) : failed
    const other = isQuietFailure && same(bumped, healthy) ? await readPanel({ open, item, fill: [name] }) : bumped

    if (!other || same(other, healthy)) return

    const gone = without(healthy, other)
    const shown = without(other, healthy)

    if (!isQuietFailure && shown.some((line) => trouble.test(line)) && !shown.some((line) => zero.test(line))) return

    const isWrong = other.includes(healthy[0]) && [...gone, ...shown].some((line) => /\d/.test(line))

    faults.set(name + '|' + panelLabel(item), { item, name, isWrong, text: isQuietFailure ? `${panelLabel(item)} still shows ${quote(gone) || 'its default'} with no error` : `${panelLabel(item)} loses ${quote(gone) || 'nothing'} and shows ${quote(shown) || 'nothing'} instead, with no error` })
  }, 8)

  const names = [...new Set([...faults.values()].map((row) => row.name))].sort()

  return names.map((name) => {
    const rows = [...faults.values()].filter((row) => row.name === name).toSorted((first, second) => first.text.localeCompare(second.text))

    return {
      rule: 'failed-read-panel/' + name, priority: rows.some((row) => row.isWrong) ? 1 : 2, check: 'States', title: `The ${labelOf(name, profile.requests)} can fail to load in a panel and nothing says so`,
      measure: `${name} returned 500. ${rows.map((row) => row.text).join('. ')}.`, fix: failedFix, state: rows[0].item.state, box: rows[0].item.button.box,
    }
  })
}

const checkChoices = async ({ open, home }) => {
  const choices = await open({ state: home }, async ({ page }) => {
    const found = await page.evaluate(listChoices)

    return Promise.all(found.map(async (choice) => ({ ...choice, before: await page.evaluate(readAlerts, choice.index) })))
  })
  const rows = await pool(choices.filter((choice) => choice.before.length), (choice) => open({ state: home }, async ({ page, settle }) => {
    await page.evaluate(listChoices)
    await page.locator(`[data-sweep-choice="${choice.index}"]`).click()
    await settle()

    return { ...choice, after: await page.evaluate(readAlerts, choice.index) }
  }))
  const changed = rows.filter((row) => row.after.join('|') !== row.before.join('|'))

  return [changed.length ? {
    rule: 'choice-changes-alert', priority: 1, check: 'Content', title: 'Changing a view option changes a warning elsewhere on the page',
    measure: `Before: ${quote(changed[0].before)}. After: ` + changed.map((row) => `${row.name} shows ${quote(row.after) || 'no warning'}`).join('. ') + '.',
    fix: 'Load the warning on its own, not from data that a tab or date range filters.', state: home, box: changed[0].box,
  } : { rule: 'choice-changes-alert', pass: true }]
}

const contrastKey = (item) => item.text + '|' + item.theme

const openPanel = async ({ open, state, button, width, theme }) => open({ state, width, theme }, async ({ page, settle, crashes }) => {
  const list = await page.evaluate(listButtons)
  const target = list.find((item) => item.name === button.name && item.card === button.card)

  if (!target) return { kind: 'missing' }

  const before = await page.evaluate(() => window.__sweep.lines().join('\n'))
  const squeezeBefore = await page.evaluate(measureSqueeze)
  const unknownBefore = await page.evaluate(() => window.__sweep.unknown.length)

  await page.locator(`[data-sweep="${target.index}"]`).click()
  await settle()

  const result = await page.evaluate(describeOpen, target.index)

  result.crashes = crashes
  result.unknown = await page.evaluate((count) => window.__sweep.unknown.slice(count), unknownBefore)

  if (result.kind === 'none') {
    result.changed = result.text !== before

    if (result.changed) {
      await page.locator(`[data-sweep="${target.index}"]`).click({ timeout: 1500 }).catch(() => {})
      await settle()
      result.toggles = await page.evaluate(() => window.__sweep.lines().join('\n')) === before
    }

    return result
  }

  if (result.kind !== 'panel') return result

  result.view = await panelView(page, theme, width)
  result.squeeze = []

  if (!result.modal && !result.covers) {
    const after = await page.evaluate(measureSqueeze)

    result.squeeze = after.flatMap((item) => {
      const earlier = squeezeBefore.find((other) => other.text === item.text && Boolean(other.height) === Boolean(item.height))

      return earlier && (item.lines > earlier.lines + 1 || item.overflow > earlier.overflow + 4 || item.height > earlier.height * 1.5) ? [{ ...item, earlier }] : []
    })
  }

  if (result.covers && !result.focusInside) {
    await page.keyboard.press('Tab')
    result.behind = !await page.evaluate(isFocusInside)
  }

  await page.keyboard.press('Escape')
  await settle()
  Object.assign(result, await page.evaluate(afterEscape, target.index))

  return result
})

const limits = ['-5', '0.001', '']
const tryNumbers = async ({ open, state, button }) => open({ state }, async ({ page, settle }) => {
  const target = (await page.evaluate(listButtons)).find((item) => item.name === button.name && item.card === button.card)

  await page.locator(`[data-sweep="${target.index}"]`).click()
  await settle()

  const rows = []

  for (const field of await page.evaluate(listNumberFields)) {
    for (const input of limits) {
      await page.locator(`[data-sweep-field="${field.index}"]`).fill(input)
      await settle()
      rows.push({ ...field, input, ...await page.evaluate(readField, field.index) })
    }
  }

  return rows
})

const checkPanels = async ({ open, states, home }) => {
  const seen = new Set()
  const jobs = []

  for (const item of states.filter((row) => !row.failing)) {
    for (const button of item.buttons) {
      const key = button.name + '|' + button.card

      if (!button.name || button.disabled || button.solo || seen.has(key)) continue

      seen.add(key)
      jobs.push({ state: item.state, button })
    }
  }

  const desktop = await pool(jobs, async (job) => ({ ...job, ...await openPanel({ open, ...job, width: 1440, theme: 'dark' }) }))
  const panels = desktop.filter((item) => item.kind === 'panel')
  const phone = await pool(panels, async ({ state, button }) => ({ state, button, ...await openPanel({ open, state, button, width: 390, theme: 'light' }) }))
  const numbers = await pool(panels.filter((item) => item.inputs.length), async (item) => ({ item, rows: await tryNumbers({ open, ...item }) }))
  const tests = []
  const add = (rule, items, describe) => tests.push(items.length ? { rule, state: items[0].state, box: items[0].button?.box, ...describe(items) } : { rule, pass: true })
  const faults = (item) => [!item.focusInside && 'focus stays outside', !item.closed && 'Escape does not close it', item.closed && !item.returned && 'focus does not return to the button'].filter(Boolean)

  add('panel-keyboard', panels.filter((item) => faults(item).length), (items) => ({
    priority: 2, check: 'Accessibility', title: 'Panels do not work from the keyboard',
    measure: items.map((item) => `${panelLabel(item)}: ${faults(item).join(', ')}`).join('. ') + `. ${panels.length} panels tested.`,
    fix: 'Move focus into the panel, close it on Escape and return focus to the button that opened it.',
  }))
  add('focus-behind-panel', phone.filter((item) => item.behind), (items) => ({
    priority: 2, check: 'Accessibility', title: 'On phones Tab reaches controls hidden behind a panel',
    measure: `At 390px ${quote(items.map(panelLabel))} covers the screen while Tab moves behind it.`,
    fix: 'Keep the covered page inert while the panel covers it.', width: 390, theme: 'light',
  }))
  add('squeezed-by-panel', panels.filter((item) => item.squeeze?.length), (items) => ({
    priority: 2, check: 'Fit', title: 'Opening a side panel squashes the page',
    measure: items.map((item) => `${panelLabel(item)}: ` + item.squeeze.slice(0, 4).map((row) => row.overflow ? `"${row.text}" overflows by ${row.overflow}px` : row.height ? `"${row.text}" grows from ${row.earlier.height}px to ${row.height}px high` : `"${row.text}" goes from ${row.earlier.lines} to ${row.lines} lines`).join(', ')).join('. ') + ' at 1440px.',
    fix: 'Lay the cards out by the width they have, not by the window width.',
  }))
  add('toggle-state', desktop.filter((item) => item.toggles && !item.exposes), (items) => ({
    priority: 3, check: 'Accessibility', title: 'A switch-like button does not say it is on',
    measure: `${quote(items.map(panelLabel))} changes the page and back, with no aria-pressed or aria-expanded.`, fix: 'Expose the state with aria-pressed.',
  }))
  add('panel-crash', desktop.filter((item) => item.crashes?.length), (items) => ({
    priority: 1, check: 'States', title: 'A button breaks the page', measure: items.map((item) => `${panelLabel(item)}: ${item.crashes[0]}`).join('. ').slice(0, 300), fix: 'Fix the error this click raises.',
  }))

  for (const { item, rows } of numbers) {
    const accepted = rows.filter((row) => row.enabled && !row.told)

    if (!rows.length) continue

    const rule = 'number-limits/' + slug(item.button.name)

    if (tests.some((test) => test.rule === rule)) continue

    add(rule, accepted.length ? [item] : [], () => ({
      priority: 2, check: 'Forms', title: `${item.button.name} accepts amounts it should refuse`,
      measure: `"${rows[0].label}": ` + accepted.map((row) => `${row.input === '' ? 'Empty' : row.input} leaves "${row.action}" enabled with no message`).join('. ') + '.',
      fix: 'Say the allowed range beside the field and keep the button disabled until the value fits.',
    }))
  }

  const complete = panels.filter((item) => !item.unknown?.length)
  const quotes = complete.filter((item) => item.button.money.length && item.text.match(money))
  const changed = quotes.flatMap((item) => {
    const inside = [...item.text.match(money), ...item.inputs].map(value)
    const missing = item.button.money.filter((amount) => !amount.endsWith('k') && value(amount) > 0 && !inside.includes(value(amount)))

    return missing.length ? [{ ...item, missing }] : []
  })
  const prefills = new Map()

  for (const item of complete.filter((row) => row.inputs.some((input) => Number(input) > 0))) {
    const key = item.button.name

    prefills.set(key, [...(prefills.get(key) ?? []), item])
  }

  const uneven = [...prefills.values()].filter((items) => new Set(items.map((item) => item.inputs.join())).size > 1)

  add('action-amounts', changed, () => ({
    priority: 2, check: 'Content', title: 'The amount changes between the page and the dialog',
    measure: changed.map((item) => `${panelLabel(item)} sits beside ${item.missing.join(', ')}, which its dialog never shows`).join('. ') + '.',
    fix: 'Use one calculated amount for the text, the prefilled field and the price in the dialog.',
  }))
  add('action-prefill', uneven.flat(), () => ({
    priority: 1, check: 'Content', title: 'The same action starts with different amounts',
    measure: uneven.map((items) => `${items[0].button.name} opens with ${items.map((item) => item.inputs.join(' ') + ' from ' + (item.button.card || 'the page')).join(' and ')}`).join('. ') + '. One of them asks for the wrong amount.',
    fix: 'Calculate the amount once and pass the same value from every button.',
  }))

  return { tests, desktop, phone, panels, home }
}

const codePattern = /^[a-z]+(?:_[a-z]+)+$|^[a-z]\d{1,2}\b|\bNos\b|^[A-Z][a-z]{2} ?\d$/
const commonPattern = /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Day|Top|Max|Min|Row|Tab) ?\d$/

const checkContent = ({ states, base, home, panels }) => {
  const tests = []
  const healthy = states.filter((item) => !item.failing)
  const everywhere = [...healthy.flatMap((item) => item.lines.map((line) => ({ line, state: item.state, box: item.texts.find((text) => text.text === line)?.box }))), ...panels.flatMap((item) => item.text.split('\n').map((line) => ({ line, state: item.state, box: item.button.box, where: item.button.name })))]
  const add = (rule, items, describe) => tests.push(items.length ? { rule, state: items[0].state, box: items[0].box, ...describe(items) } : { rule, pass: true })
  const dates = everywhere.filter(({ line }) => /\b\d{4}-\d\d-\d\d\b/.test(line))
  const codes = [...everywhere, ...states.filter((item) => item.failing).flatMap((item) => item.lines.map((line) => ({ line, state: item.state, box: item.texts.find((text) => text.text === line)?.box })))]
    .filter(({ line }) => line.length < 60 && line.split(' · ').some((part) => codePattern.test(part) && !commonPattern.test(part)))
  const tiny = healthy.flatMap((item) => item.shares.filter((line) => /(?:^|\s)0(?:\.0+)?%/.test(line) && line.match(money)?.some((amount) => value(amount) > 0)).map((line) => ({ line, state: item.state })))
  const bases = new Map()

  for (const [index, line] of base.lines.entries()) {
    const kind = line.match(/\b(?:before tax|incl\.? [\w .%]*(?:tax|GST|VAT))/i)?.[0].toLowerCase()
    const amount = kind && (line.match(money)?.[0] ?? base.lines[index + 1]?.match(money)?.[0])

    if (amount) bases.set(kind, [...(bases.get(kind) ?? []), { line: line.slice(0, 70), amount }])
  }

  const uneven = [...bases].filter(([, items]) => new Set(items.map((item) => value(item.amount))).size > 1)
  const sizes = new Map()

  for (const heading of base.headings.filter((item) => item.level === 'h2')) sizes.set(heading.size, [...(sizes.get(heading.size) ?? []), heading])

  add('raw-dates', dates, (items) => ({ priority: 3, check: 'Content', title: 'Dates show in database format', measure: quote(items.map((item) => item.line)) + (items[0].where ? ` in ${items[0].where}` : '') + '.', fix: 'Use the same readable date format as the rest of the page.' }))
  add('raw-codes', codes, (items) => ({ priority: 2, check: 'Content', title: 'Internal codes show on the page', measure: quote(items.map((item) => item.line), 6) + '.', fix: 'Use the words a customer knows for regions, units and levels.' }))
  add('zero-share', tiny, (items) => ({ priority: 3, check: 'Content', title: 'A small share reads 0%', measure: quote(items.map((item) => item.line)) + '.', fix: 'Show "<1%" for a share above zero.' }))
  add('same-basis-totals', uneven, (items) => ({ state: home, box: base.texts.find((text) => text.text === uneven[0][1].at(-1).line)?.box, priority: 2, check: 'Content', title: 'Totals with the same label disagree', measure: items.map(([kind, rows]) => `${kind}: ` + [...new Map(rows.map((row) => [value(row.amount), row])).values()].map((row) => `${row.amount} ("${row.line}")`).join(', ')).join('. ') + '.', fix: 'Make the totals cover the same charges, or say what each leaves out.' }))
  add('heading-sizes', sizes.size > 1 ? [...sizes.values()].map(([heading]) => ({ ...heading, state: home })) : [], () => ({ priority: 3, check: 'Typography', title: 'Card titles come in different sizes', measure: [...sizes].map(([size, items]) => `${size}: ${quote(items.map((item) => item.text), 6)}`).join('. ') + '.', fix: 'Use one title size for cards on the same level.' }))

  return tests
}

const checkTable = async ({ open, home }) => open({ state: home }, async ({ page, settle }) => {
  const table = await page.evaluate(measureTable)
  const tests = []
  const add = (rule, failed, detail) => tests.push(failed ? { rule, state: home, box: table?.box, ...detail } : { rule, pass: true })
  const repeated = [...new Set(table?.names ?? [])].filter((name) => table.names.filter((item) => item === name).length >= 3)

  add('table-semantics', Boolean(table), { priority: 2, check: 'Accessibility', title: 'The table is not a table for screen readers', measure: `${table?.count} rows share ${table?.header.length} columns (${table?.header.filter(Boolean).join(', ')}) with no table, row or cell roles.`, fix: 'Use table markup or table, row, columnheader and cell roles.' })
  add('repeated-names', repeated.length > 0, { priority: 3, check: 'Accessibility', title: 'Row buttons all have the same name', measure: repeated.map((name) => `"${name}" ${table.names.filter((item) => item === name).length} times`).join(', ') + '.', fix: 'Include the row name, such as "Actions for acme-1".' })

  const search = page.locator('input[type="search"]:visible, input[placeholder^="Search"]:visible').first()

  if (table && await search.count()) {
    const misses = []

    for (const [index, cell] of table.first.entries()) {
      const term = cell.split(' · ')[0]

      if (!term || !/[a-z]{3}/i.test(term) || !table.header[index]) continue

      await search.fill(term)
      await settle()

      if (await page.evaluate((columns) => window.__sweep.countRows(columns), table.columns) <= 1) misses.push(`${table.header[index]} ("${term}")`)
    }

    await search.fill('zzzqqq')
    await settle()

    const empty = await page.evaluate(() => window.__sweep.lines().filter((line) => /\b0 of 0\b/.test(line)))

    add('search-misses', misses.length > 0, { priority: 3, check: 'Forms', title: 'Search ignores a column the table shows', measure: 'No results for ' + misses.join(', ') + '.', fix: 'Search every text column, or say what the search covers.' })
    add('search-empty-count', empty.length > 0, { priority: 3, check: 'Content', title: 'An empty search shows a pointless count', measure: quote(empty) + ' under the no results message.', fix: 'Hide the count when nothing matches.' })
  }

  return tests
})

const checkHints = async ({ open, home }) => open({ state: home }, async ({ page }) => {
  const found = []

  for (const hint of await page.evaluate(listHoverHints)) {
    await page.locator(`[data-sweep-hint="${hint.index}"]`).hover({ timeout: 1500 }).catch(() => {})

    const text = await page.locator('[role="tooltip"]').first().textContent({ timeout: 900 }).catch(() => null)

    if (text?.trim()) found.push({ ...hint, tip: text.trim().slice(0, 80) })

    await page.mouse.move(0, 0)
    await page.locator('[role="tooltip"]').first().waitFor({ state: 'detached', timeout: 1500 }).catch(() => {})
  }

  return [found.length ? {
    rule: 'hover-only', priority: 2, check: 'Accessibility', title: 'Some details only show on mouse hover',
    measure: found.map((item) => `"${item.text}" hides "${item.tip}"`).join('. ') + '.', fix: 'Show the detail on the page or put it on a control that takes focus and taps.', state: home, box: found[0].box,
  } : { rule: 'hover-only', pass: true }]
})

const checkStates = ({ states, panels, phone, home }) => {
  const base = new Set(states.filter((item) => item.state === home).flatMap((item) => item.views.flatMap((view) => contrastIssues(view).map((text) => contrastKey({ ...text, theme: view.theme })))))
  const faint = []
  const extra = new Map()
  const consider = (view, where, state, box) => {
    for (const item of contrastIssues(view)) {
      if (base.has(contrastKey({ ...item, theme: view.theme })) || item.disabled) continue

      faint.push({ text: item.text, ratio: item.ratio, theme: view.theme, where, state, box: box ?? item.box })
    }
  }
  const baseTitles = new Set(buildAudit(states.find((item) => item.state === home).views, {}).findings.map((item) => ruleFor(item)))

  for (const item of states) for (const view of item.views) consider(view, item.state, item.state)

  for (const item of [...panels, ...phone].filter((row) => row.view)) {
    consider(item.view, item.button.name, item.state, item.button.box)

    for (const row of buildAudit([item.view], {}).findings.filter((finding) => ['Forms', 'Accessibility', 'Fit'].includes(finding.check) && !/44px|Scroll area|Ellipsis/.test(finding.title))) {
      const key = 'panel/' + ruleFor(row)

      if (!extra.has(key)) extra.set(key, { ...row, rule: key, places: new Set(), state: item.state, box: item.button.box })

      extra.get(key).places.add(item.button.name)
    }
  }

  for (const item of states.filter((row) => row.state !== home)) {
    for (const row of buildAudit(item.views, {}).findings.filter((finding) => finding.check === 'Fit' && !/44px|Ellipsis|Scroll area|partly/.test(finding.title))) {
      const key = 'state/' + ruleFor(row)

      if (baseTitles.has(ruleFor(row))) continue
      if (!extra.has(key)) extra.set(key, { ...row, rule: key, places: new Set(), state: item.state })

      extra.get(key).places.add(item.state)
    }
  }

  const unique = [...new Map(faint.map((item) => [item.text + item.theme, item])).values()].sort((first, second) => first.ratio - second.ratio)

  return [
    unique.length ? { rule: 'state-contrast', priority: 2, check: 'Contrast', title: 'Faint text in other states and panels', measure: unique.slice(0, 6).map((item) => `"${item.text.slice(0, 50)}" ${item.ratio.toFixed(2)}:1 in ${item.theme} (${item.where})`).join(', ') + '.', fix: 'Use an ink that reaches 4.5:1 on its surface.', state: unique[0].state, box: unique[0].box } : { rule: 'state-contrast', pass: true },
    ...[...extra.values()].map(({ places, title, measure, ...row }) => ({ ...row, title: `${title} in ${[...places].slice(0, 3).join(', ')}`, measure })),
  ]
}

const collectStates = async ({ open, profile }) => {
  const views = [{ width: 1440, theme: 'dark' }, { width: 390, theme: 'light' }]
  const jobs = profile.states.flatMap(({ value: state }) => views.map((view) => ({ state, ...view })))
  const rows = await pool(jobs, (job) => open({ ...job, delay: job.state === 'loading' ? 6000 : 0 }, async ({ page, crashes }) => {
    const view = await measureView(page, job.theme + '-' + job.width, job.theme, job.width)

    return { ...job, view, crashes, snapshot: await page.evaluate(snapshot), buttons: await page.evaluate(listButtons) }
  }).catch((error) => ({ ...job, gap: error.message.split('\n')[0] })))

  return profile.states.map(({ value: state }) => {
    const [desktop, phone] = rows.filter((row) => row.state === state)
    const gap = desktop.gap || phone.gap

    if (gap) return { state, gap, failing: true, lines: [], buttons: [], views: [], texts: [], shares: [], headings: [] }

    return { state, ...desktop.snapshot, buttons: desktop.buttons, texts: desktop.view.texts, views: [desktop.view, phone.view], crashes: desktop.crashes, failing: /fail|error|loading|offline/.test(state) }
  })
}

const previewOf = (test, states, home, profile) => {
  const state = states.find((item) => item.state === test.state && !item.gap) ?? states.find((item) => item.state === home)
  const anchor = test.box && anchorFor(state.boxes, test.box)

  return { state: state.state, anchor: profile.anchors.includes(anchor) ? anchor : Object.keys(state.boxes).find((name) => profile.anchors.includes(name)), width: test.width ?? 1440, theme: test.theme ?? 'dark' }
}

const toolFiles = ['audit-sweep.js', 'sweep-page.js', 'audit-rules.js', 'audit-page.js']
const toolHash = async () => {
  const hash = createHash('sha256')

  for (const file of toolFiles) hash.update(await Bun.file(join(import.meta.dir, file)).text())

  return hash.digest('hex')
}

export const servePage = async (id) => {
  const profile = profileFor(id)

  if (!profile) throw new Error('Unknown simulator ' + id + '.')

  const html = await (await simulatorFile(profile)).text()
  const keepLayout = "<script>window.postMessage = (message) => { if (message && message.type === 'layout') window.__boxes = message.value.boxes }</script>"
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => new Response(html.replace('<head>', '<head>' + keepLayout).replaceAll('__SCENARIO__', profile.initial).replaceAll('__THEME__', 'dark'), { headers: { 'content-type': 'text/html; charset=utf-8' } }),
  })

  return { profile, html, url: 'http://127.0.0.1:' + server.port + '/', stop: () => server.stop(true) }
}

export const sweepPage = async (browser, { profile, html }, out) => {
  const open = opener(browser, html)
  const home = profile.initial
  const states = await collectStates({ open, profile })
  const base = states.find((item) => item.state === home)

  if (base.gap) throw new Error('The preview never settled in ' + home + ': ' + base.gap)

  const context = { open, profile, home, states, base }
  const { tests: panelTests, desktop, phone, panels } = await checkPanels(context)
  const reads = await checkReads(context)
  const groups = [
    reads,
    await checkPanelReads({ ...context, panels }),
    await checkChoices(context),
    await checkLoading(context),
    panelTests,
    checkContent({ ...context, panels }),
    await checkTable(context),
    await checkHints(context),
    checkStates({ ...context, panels, phone }),
  ]
  const tests = groups.flat()
  const findings = tests.filter((test) => !test.pass).map(({ box, width, theme, state, ...test }) => ({ ...test, preview: previewOf({ box, width, theme, state }, states, home, profile) }))
  const gaps = [
    ...states.filter((item) => item.gap).map((item) => `State ${item.state} did not settle.`),
    ...desktop.filter((item) => item.unknown?.length).map((item) => `${item.button.name} needs ${[...new Set(item.unknown)].join(', ')}, which the sample data lacks.`),
    ...desktop.filter((item) => item.kind === 'none' && !item.changed).map((item) => `${item.button.name} did nothing visible in the preview.`),
    ...(profile.thin ?? []).map((name) => `The recorded ${labelOf(name, profile.requests)} reply was empty, so the page was never seen with any.`),
    ...(profile.failed ?? []).map((name) => `${name} already failed while recording, so its loaded state is missing.`),
  ]
  const covered = [
    ...(profile.recorded ? [`Replies recorded from ${profile.target} on ${profile.recorded}. Writes were blocked.`] : []),
    `States opened at 1440px dark and 390px light: ${states.filter((item) => !item.gap).map((item) => item.state).join(', ')}.`,
    `Requests failed one at a time: ${base.requests.filter((name) => !name.startsWith('my_')).join(', ')}.`,
    `Buttons clicked: ${desktop.map(panelLabel).join(', ')}.`,
    `Panels and dialogs tested with the keyboard: ${panels.map(panelLabel).join(', ')}.`,
  ]
  const result = {
    hash: createHash('sha256').update(html).digest('hex'),
    tool: await toolHash(),
    covered, gaps, findings,
    passed: tests.filter((test) => test.pass).map((test) => test.rule),
    cases: states.map(({ state, gap }) => ({
      id: state, state, ...(gap && { gap: 'This state did not settle.' }), findings: [],
      tests: state === home ? tests.map((test) => ({ key: test.rule, title: test.title ?? test.rule, pass: Boolean(test.pass), measure: test.measure ?? '' })) : [],
    })),
  }

  await Bun.write(join(out, 'sweep.json'), JSON.stringify(result, null, 2))

  return result
}
