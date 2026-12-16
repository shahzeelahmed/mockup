import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

import { markVariants, measurePage, unlockScroll } from './audit-page.js'
import { buildAudit } from './audit-rules.js'
import { printSummary } from './audit-report.js'

const viewSizes = { 1440: 900, 1280: 800, 768: 1024, 390: 844 }

export const parseView = (name) => {
  const [theme, width] = name.split('-')

  if (!['dark', 'light'].includes(theme) || !viewSizes[width]) throw new Error(`Unknown view ${name}. Use dark or light with ${Object.keys(viewSizes).join(', ')}, such as dark-1440`)

  return { name, theme, width: Number(width), height: viewSizes[width], caption: `${theme === 'dark' ? 'Dark' : 'Light'}, ${width}px` }
}

const cookiesFor = (url, pairs) =>
  pairs.map((pair) => {
    const [name, ...rest] = pair.split('=')

    return { name, value: rest.join('='), url: new URL(url).origin }
  })

const capture = async (browser, url, view, options) => {
  const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, colorScheme: view.theme })

  await context.addCookies(cookiesFor(url, options.cookie))

  const page = await context.newPage()

  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
  await page.evaluate((theme) => document.documentElement.setAttribute('data-theme', theme), view.theme)

  if (options.wait) await page.waitForSelector(options.wait, { timeout: 15000 })

  await page.waitForTimeout(Number(options.settle))

  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth)

  await page.evaluate(unlockScroll)
  await page.waitForTimeout(200)

  const labels = options.variants ? await page.evaluate(markVariants) : []

  if (options.variants && !labels.length) throw new Error('No variants found: --variants needs <figure> elements with a <figcaption>')

  const scopes = options.variants ? labels.map((label, index) => ({ label, scope: `[data-audit-variant="${index}"]`, image: `${view.name}-v${index + 1}.png` })) : [{ label: '', scope: null, image: `${view.name}.png` }]
  const results = []

  for (const { label, scope, image } of scopes) {
    const measured = await page.evaluate(measurePage, scope)

    if (scope) await page.locator(scope).screenshot({ path: join(options.out, image) })
    else await page.screenshot({ path: join(options.out, image), fullPage: true })

    results.push({ ...view, ...measured, label, scrollWidth, image: join(options.out, image) })
  }

  await context.close()

  return results
}

const referencePattern = /^(current|original|reference|today|before)\b/i

export const auditUrl = async (url, options) => {
  const settings = { views: 'dark-1440,light-1440,dark-390', cookie: [], settle: '600', title: '', app: '', ...options }
  const views = settings.views.split(',').map(parseView)

  await mkdir(settings.out, { recursive: true })

  const browser = await chromium.launch()

  try {
    const measured = []

    for (const view of views) measured.push(await capture(browser, url, view, settings))

    const { pathname } = new URL(url)
    const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    const results = measured[0].map((first, index) => {
      const variantViews = measured.map((viewResults) => viewResults[index])
      const audit = buildAudit(variantViews, { title: [settings.title || pathname, first.label].filter(Boolean).join(' · '), app: settings.app, target: pathname, date })

      return { label: first.label, isReference: referencePattern.test(first.label.replace(/^\d+\s*/, '')), audit, views: variantViews, file: join(settings.out, settings.variants ? `audit-v${index + 1}.json` : 'audit.json') }
    })
    const measurements = join(settings.out, 'measurements.json')

    for (const result of results) await Bun.write(result.file, JSON.stringify(result.audit, null, 2))

    await Bun.write(measurements, JSON.stringify(measured.flat(), null, 2))

    return { results, measurements }
  } finally {
    await browser.close()
  }
}

const main = async () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', default: join(tmpdir(), `audit-${Date.now()}`) },
      views: { type: 'string' },
      cookie: { type: 'string', multiple: true },
      wait: { type: 'string' },
      settle: { type: 'string' },
      title: { type: 'string' },
      app: { type: 'string' },
      variants: { type: 'boolean' },
    },
  })
  const [url] = positionals

  if (!url) throw new Error('Usage: bun audit.js <url> [--out dir] [--views dark-1440,light-1440,dark-390] [--cookie name=value] [--wait selector] [--title text] [--app name] [--variants]')

  const options = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined))
  const { results, measurements } = await auditUrl(url, options)

  for (const result of results) printSummary(result, measurements, results.length > 1)
}

if (import.meta.main) await main()
