import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { markUnnamedControls, waitForContent } from './audit-evidence.js'
import { measureAccessibility, measurePage, unlockScroll } from './audit-page.js'
import { buildAudit } from './audit-rules.js'

export const loadFixtures = async (file, defaults, parseView) => {
  const { template, states, views } = await Bun.file(file).json()

  if (!Array.isArray(states) || !states.length) throw new Error('Specify at least one fixture state.')

  const html = await Bun.file(resolve(dirname(file), template)).text()
  const names = new Set()
  const cases = []

  for (const { value, wait, views: overrides } of states) {
    if (typeof value !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) || names.has(value)) throw new Error('Use unique kebab-case fixture states.')
    if (wait != null && (typeof wait !== 'string' || !wait.trim())) throw new Error('Use a selector to wait for a fixture state.')

    names.add(value)

    const selected = overrides ?? views ?? defaults.map(view => view.name)

    if (!Array.isArray(selected) || !selected.length || new Set(selected).size !== selected.length) throw new Error('Provide distinct views for ' + value + '.')

    for (const name of selected) {
      cases.push({ id: value + '-' + name, state: value, wait, view: parseView(name) })
    }
  }

  const hash = createHash('sha256').update(html).update(JSON.stringify(cases)).digest('hex')

  return { hash, html, cases }
}

const sample = async (browser, html, { id, state, wait, view }, settings) => {
  const { width, height, theme } = view
  const row = { id, state, width, theme, tests: [] }
  const context = await browser.newContext({ offline: true, serviceWorkers: 'block', viewport: { width, height }, colorScheme: theme })

  try {
    await context.route('**/*', route => route.abort())

    const page = await context.newPage()
    let crashed = false

    page.on('pageerror', () => { crashed = true })
    await page.setContent('<iframe sandbox="allow-scripts" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>')
    await page.locator('iframe').evaluate((element, source) => {
      element.srcdoc = source
    }, html.replaceAll('__SCENARIO__', state).replaceAll('__THEME__', theme))

    const frame = page.mainFrame().childFrames()[0]

    await frame.waitForURL('about:srcdoc', { timeout: 10000 })
    await frame.evaluate(theme => document.documentElement.dataset.theme = theme, theme)

    if (wait) await frame.waitForSelector(wait, { timeout: settings.readyTimeout || 1000 })

    await frame.evaluate(async () => { await document.fonts.ready })
    await page.waitForTimeout(Number(settings.settle))

    if (!wait && !await waitForContent(frame, settings.readyTimeout)) return { ...row, gap: 'Fixture still loading.' }

    const initial = await frame.evaluate(measurePage, { viewportOnly: true })
    const scrollWidth = await frame.evaluate(() => document.documentElement.scrollWidth)

    await page.screenshot({ path: join(settings.out, 'fixture-' + id + '.png') })
    await frame.evaluate(unlockScroll)
    await page.waitForTimeout(200)

    const measured = await frame.evaluate(measurePage)

    if (!measured.texts.length && !measured.controls.length && !measured.boxes.length) return { ...row, gap: 'No measurable fixture content.' }

    await markUnnamedControls(frame)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForTimeout(150)

    const access = await frame.evaluate(measureAccessibility, null)

    if (crashed) return { ...row, gap: 'The fixture raised a browser error.' }

    const audit = buildAudit([{ ...view, ...measured, ...access, initial, scrollWidth, settled: true }], {})
    const tests = audit.checks.map(({ name, verdict, measure }) => ({
      key: id + '/' + name, title: name, pass: verdict === 'pass', measure,
    }))

    return { ...row, tests, findings: audit.findings, alerts: measured.alerts }
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error

    return { ...row, gap: 'The fixture did not reach its requested state.' }
  } finally {
    await context.close()
  }
}

export const sampleFixtures = async (browser, fixtures, settings) => {
  const cases = []

  for (const spec of fixtures.cases) {
    cases.push(await sample(browser, fixtures.html, spec, settings))
  }

  return { hash: fixtures.hash, cases }
}
