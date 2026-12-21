import { mkdir, statfs } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

import { captureFullPage, markUnnamedControls, probeInteractions, waitForContent, watchRequests, watchWarnings } from './audit-evidence.js'
import { coverageGaps, failed, reviewGuide } from './audit-review.js'
import { markVariants, measureAccessibility, measurePage, unlockScroll } from './audit-page.js'
import { addSweep, recordCapture } from './audit-protocol.js'
import { anchorFor, servePage, sweepPage } from './audit-sweep.js'
import { loadFixtures, sampleFixtures } from './audit-simulation.js'
import { buildAudit } from './audit-rules.js'
import { compactSummary, printSummary } from './audit-report.js'

const viewSizes = { 1440: 900, 1280: 800, 1024: 768, 768: 1024, 390: 844, 320: 640 }

export const parseView = (name) => {
  const [theme, width] = name.split('-')

  if (!['dark', 'light'].includes(theme) || !Object.hasOwn(viewSizes, width) || name !== theme + '-' + width) throw new Error(`Unknown view ${name}. Use dark or light with ${Object.keys(viewSizes).join(', ')}, such as dark-1440`)

  return { name, theme, width: Number(width), height: viewSizes[width], caption: `${theme === 'dark' ? 'Dark' : 'Light'}, ${width}px` }
}

const cookiesFor = (url, pairs) =>
  pairs.map((pair) => {
    const [name, ...rest] = pair.split('=')

    return { name, value: rest.join('='), url: new URL(url).origin }
  })

const referencePattern = /^(current|original|reference|today|before)\b/i
const numberPattern = /^v?0*(\d+)\b[\s·.:-]*/i

export const selectVariants = (rows, selected) => {
  if (!selected) return rows

  const wanted = selected.trim().toLowerCase()
  const matches = rows.filter(({ label, isReference, number }) => {
    const title = label.replace(numberPattern, '').toLowerCase()
    const position = number ?? Number(label.match(numberPattern)?.[1])

    if (/^v?\d+$/.test(wanted)) return !isReference && position === Number(wanted.replace(/^v/, ''))

    return [title, label.toLowerCase(), `${position} · ${title}`].includes(wanted)
  })

  if (matches.length !== 1) throw new Error(`Expected one variant for "${selected}", found ${matches.length}. Available: ${rows.map((row) => row.label).join(', ')}`)

  return matches
}

const variantScopes = async (page, selected) => {
  const labels = await page.evaluate(markVariants)

  if (!labels.length) throw new Error('No variants found. Each figure needs a figcaption.')

  let nextNumber = 0

  const scopes = labels.map((label, index) => {
    if (!label) throw new Error(`Empty caption on figure ${index + 1}`)

    const isReference = referencePattern.test(label.replace(numberPattern, ''))
    const number = isReference ? 0 : Number(label.match(numberPattern)?.[1] ?? nextNumber + 1)

    if (!isReference) nextNumber = number

    return { label, number, isReference, scope: `[data-audit-variant="${index}"]`, suffix: `-v${index + 1}` }
  })

  return selectVariants(scopes, selected)
}

const openPage = async (page, url, view, options) => {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded' })

  if (response && !response.ok()) throw new Error(`Audit failed at ${view.name} (HTTP ${response.status()})`)

  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.evaluate((theme) => document.documentElement.setAttribute('data-theme', theme), view.theme)

  if (options.wait) await page.waitForSelector(options.wait, { timeout: 15000 })
  if (options.variants) await page.addStyleTag({ content: 'figure { content-visibility: visible !important }' })

  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.waitForTimeout(Number(options.settle))
}

const capture = async (browser, url, view, options) => {
  const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, colorScheme: view.theme })

  try {
    return await measureView(context, url, view, options)
  } finally {
    await context.close()
  }
}

const requireSpace = async () => {
  const { bavail, bsize } = await statfs(tmpdir())
  const free = Math.round(bavail * bsize / 1048576)

  if (free < 400) throw new Error(`Only ${free} MB is free in ${tmpdir()}. The browser needs about 400 MB there. Free some space or set TMPDIR to another folder.`)
}

const measureView = async (context, url, view, options) => {
  await context.addCookies(cookiesFor(url, options.cookie))

  const page = await context.newPage()
  const errors = []

  page.on('pageerror', (error) => errors.push(error.message))

  const failures = watchRequests(page)
  const warnings = watchWarnings(page)
  const viewportImage = join(options.out, view.name + '-viewport.png')

  await openPage(page, url, view, options)

  let viewportSettled = true
  let initial

  if (!options.variants) {
    viewportSettled = await waitForContent(page, options.readyTimeout)
    initial = await page.evaluate(measurePage, { viewportOnly: true })

    await page.screenshot({ path: viewportImage })
  }

  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)

  await page.evaluate(unlockScroll)
  await page.waitForTimeout(200)

  if (!options.variants && options.wait) await page.waitForSelector(options.wait, { timeout: 15000 })

  const settled = options.variants || await waitForContent(page, options.readyTimeout)

  if (!options.variants && settled) await page.waitForTimeout(Number(options.settle))

  const scopes = options.variants ? await variantScopes(page, options.variant) : [{ label: '', suffix: '' }]
  const results = []

  for (const { label, number, scope, suffix, isReference = false } of scopes) {
    const ready = scope ? await waitForContent(page, options.readyTimeout, scope) : viewportSettled && settled
    const measured = await page.evaluate(measurePage, { scope })
    const image = `${view.name}${suffix}.png`

    if (!measured.texts.length && !measured.controls.length && !measured.boxes.length) {
      throw new Error(`No measurable content in ${label || 'page'} at ${view.name}. Check the page or use --wait.`)
    }

    if (scope) await page.locator(scope).screenshot({ path: join(options.out, image) })
    else await captureFullPage(page, measured.page, join(options.out, image))

    const anchors = options.simulator && await page.evaluate(() => window.__boxes)

    results.push({ ...view, ...measured, ...(anchors && { anchors }), label, number, isReference, suffix, settled: ready, scrollWidth: scope ? measured.scrollWidth : scrollWidth, image: join(options.out, image) })
  }

  if (!options.variants) Object.assign(results[0], { initial, viewportImage, warnings, failures: failures() })

  await markUnnamedControls(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.waitForTimeout(150)

  for (const [index, { scope }] of scopes.entries()) {
    const access = await page.evaluate(measureAccessibility, scope ?? null)

    Object.assign(results[index], access)
  }

  if (errors.length) throw new Error(`Page error at ${view.name}: ${errors[0]}`)

  if (options.probe.length) {
    const probePage = await context.newPage()

    await openPage(probePage, url, view, options)

    if (!await waitForContent(probePage, options.readyTimeout)) throw new Error(`Page still loading before probes in ${view.name}`)

    results[0].probes = await probeInteractions(probePage, view, options)
  }

  return results
}

const locator = (views, profile) => ({ view: name, element }) => {
  const { anchors, theme, width } = views.find((view) => view.name === name)
  const nearest = element?.box && anchorFor(anchors, element.box)
  const anchor = profile.anchors.includes(nearest) ? nearest : profile.anchors.find((item) => anchors[item])

  return { state: profile.initial, anchor, theme, width }
}

const writeCapture = async (url, settings, views, measured, simulation) => {
  const pending = views.slice(measured.length).map((view) => view.name)
  const incomplete = pending.length ? 'Incomplete capture. Missing ' + pending.join(', ') + '.' : ''
  const { profile } = settings
  const pathname = profile?.target ?? new URL(url).pathname
  const sweep = simulation?.tool && simulation
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  const results = measured[0].map((first, index) => {
    const variantViews = measured.map((viewResults) => viewResults[index])
    const errors = variantViews.filter((view) => failed(view.failures)).map((view) => view.name + ' ' + failed(view.failures))
    const coverage = [
      'Automated draft. Verify the captured states before publication.',
      variantViews.some((view) => view.settled === false) && 'Loading indicators remained.',
      errors.length && 'Fetch or XHR errors · ' + errors.join(' · ') + '. Confirm which states were available.',
    ].filter(Boolean).join(' ')
    const audit = buildAudit(variantViews, {
      title: [settings.title || pathname, first.label].filter(Boolean).join(' · '),
      app: settings.app,
      target: pathname,
      date,
      method: `Chromium measurements at ${variantViews.map((view) => view.name).join(', ')}. ${coverage}`,
      notChecked: [incomplete, ...coverageGaps(variantViews), 'Visual hierarchy, copy, data accuracy, keyboard navigation, screen readers and other interaction states need review.'].filter(Boolean).join(' '),
    }, profile && locator(variantViews, profile))

    if (profile) audit.simulator = profile.id
    if (!settings.variants) recordCapture(audit, variantViews, pending, sweep ? { hash: sweep.hash, tool: sweep.tool, cases: sweep.cases } : simulation)
    if (sweep) addSweep(audit, sweep)

    return { label: first.label, number: first.number, isReference: first.isReference, audit, views: variantViews, file: join(settings.out, `audit${first.suffix}.json`) }
  })
  const measurements = join(settings.out, 'measurements.json')

  for (const result of results) await Bun.write(result.file, JSON.stringify(result.audit, null, 2))

  await Bun.write(measurements, JSON.stringify(measured.flat(), null, 2))

  const review = join(settings.out, 'review.md')

  const warning = incomplete ? incomplete + '\n' : ''

  await Bun.write(review, warning + reviewGuide(results, date, sweep))

  const summary = warning + compactSummary(results, measurements)

  await Bun.write(join(settings.out, 'summary.txt'), summary + '\n')

  return { results, measurements, review, summary }
}

export const auditUrl = async (url, options) => {
  const settings = { cookie: [], probe: [], readyTimeout: 5000, settle: '600', title: '', app: '', ...options }

  if (settings.variant !== undefined && !settings.variant.trim()) throw new Error('Specify a variant number or title.')
  if (settings.variant) settings.variants = true

  settings.readyTimeout = Number(settings.readyTimeout)

  if (!Number.isFinite(settings.readyTimeout) || settings.readyTimeout < 0) throw new Error('Use a non-negative ready timeout in milliseconds.')
  if (settings.variants && settings.probe.length) throw new Error('Run interaction probes on a single page without --variants.')

  if (settings.simulator && (settings.variants || settings.fixtures || settings.probe.length)) throw new Error('Run --simulator on its own. It already opens every state and control.')
  if (settings.variants && settings.fixtures) throw new Error('Run fixtures on a single page without --variants.')

  const defaults = ['dark-1440', 'light-1440', 'dark-390', 'light-390']

  if (!settings.variants && !settings.probe.length) defaults.push('dark-1024', 'light-1024')

  const views = (settings.views?.split(',') ?? defaults).map(parseView)
  const fixtures = settings.fixtures && await loadFixtures(settings.fixtures, views, parseView)

  await requireSpace()
  await mkdir(settings.out, { recursive: true })

  const served = settings.simulator && await servePage(settings.simulator)

  if (served) {
    url = served.url
    settings.profile = served.profile
    settings.title ||= served.profile.title
    settings.app ||= 'Central'
  }

  const browser = await chromium.launch()

  try {
    const measured = []

    for (const view of views) {
      const rows = await capture(browser, url, view, settings)

      if (measured.length && (rows.length !== measured[0].length || rows.some((row, index) => row.label !== measured[0][index].label))) {
        throw new Error('Variant captions or order changed between views. Check the round at each width.')
      }

      measured.push(rows)

      if (!settings.variants && measured.length < views.length) await writeCapture(url, settings, views, measured)
    }

    let simulation = served && await sweepPage(browser, served, settings.out)

    if (fixtures) {
      await writeCapture(url, settings, views, measured)
      simulation = await sampleFixtures(browser, fixtures, settings)
      await Bun.write(join(settings.out, 'simulation.json'), JSON.stringify(simulation, null, 2))
    }

    return await writeCapture(url, settings, views, measured, simulation)
  } finally {
    await browser.close()
    served?.stop()
  }
}

const main = async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', default: join(tmpdir(), `audit-${Date.now()}`) },
      views: { type: 'string' },
      fixtures: { type: 'string' },
      simulator: { type: 'string' },
      cookie: { type: 'string', multiple: true },
      wait: { type: 'string' },
      probe: { type: 'string', multiple: true },
      'ready-timeout': { type: 'string' },
      settle: { type: 'string' },
      title: { type: 'string' },
      app: { type: 'string' },
      variants: { type: 'boolean' },
      variant: { type: 'string' },
      verbose: { type: 'boolean' },
    },
  })
  const [url] = positionals

  if (!url && !values.simulator) throw new Error('Usage: bun audit.js <url> | --simulator <id> [--out dir] [--views dark-1440,light-1440,dark-390,light-390] [--cookie name=value] [--wait selector] [--ready-timeout ms] [--probe selector] [--fixtures manifest.json] [--title text] [--app name] [--variants | --variant V02] [--verbose]')

  const { 'ready-timeout': readyTimeout, ...rest } = values
  const options = Object.fromEntries(Object.entries({ ...rest, readyTimeout }).filter(([, value]) => value !== undefined))
  const { results, measurements, summary } = await auditUrl(url, options)

  if (options.verbose) {
    for (const result of results) printSummary(result, measurements)
  } else {
    console.log(summary)
  }
}

if (import.meta.main) await main()
