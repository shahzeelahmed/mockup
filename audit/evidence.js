import { join } from 'node:path'

export const markUnnamedControls = async (page) => {
  const roles = ['button', 'link', 'textbox', 'searchbox', 'spinbutton', 'combobox', 'listbox', 'slider', 'switch', 'checkbox', 'radio', 'tab', 'menuitem']
  const unnamed = roles.map((role) => page.getByRole(role, { name: '', exact: true }))
  const controls = unnamed.reduce((combined, locator) => combined.or(locator))

  await controls.evaluateAll((nodes) => {
    for (const node of nodes) node.setAttribute('data-audit-unnamed', '')
  })
}

export const captureFullPage = async (page, size, path) => {
  const session = await page.context().newCDPSession(page)
  const clip = { ...size, x: 0, y: 0, scale: 1 }

  try {
    await session.send('Emulation.setScriptExecutionDisabled', { value: true })

    const { data } = await session.send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true })

    await Bun.write(path, Buffer.from(data, 'base64'))
  } finally {
    await session.send('Emulation.setScriptExecutionDisabled', { value: false })
    await session.detach()
  }
}

export const watchWarnings = (page) => {
  const counts = {}

  page.on('console', (message) => {
    if (!['warning', 'error'].includes(message.type())) return

    const value = message.text()
    const category = /non-element root node that cannot be animated/i.test(value) ? 'Transition root cannot animate'
      : /onScopeDispose.*no active effect scope/i.test(value) ? 'Cleanup has no active scope'
      : /hydration.*mismatch/i.test(value) ? 'Hydration mismatch'
      : /duplicate keys/i.test(value) ? 'Duplicate keys'
      : /\[Vue warn\]/i.test(value) ? 'Other Vue warning'
      : null

    if (category) counts[category] = (counts[category] ?? 0) + 1
  })

  return counts
}

export const watchRequests = (page) => {
  const failures = new Map()
  const count = (key) => failures.set(key, (failures.get(key) ?? 0) + 1)
  const isData = (request) => ['xhr', 'fetch'].includes(request.resourceType())

  page.on('response', (response) => {
    if (isData(response.request()) && response.status() >= 400) count('HTTP ' + response.status())
  })
  page.on('requestfailed', (request) => {
    if (isData(request) && request.failure()?.errorText !== 'net::ERR_ABORTED') count('Network failure')
  })

  return () => Object.fromEntries(failures)
}

const isBusy = (scope) => {
  const root = scope ? document.querySelector(scope) : document.body
  const visible = (node) => node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && node.getClientRects().length > 0

  if (!root || root.matches('[aria-busy="true"]') || [...root.querySelectorAll('[aria-busy="true"]')].some(visible)) return true

  return /^[ \t]*(?:loading|please wait)(?:[ \t]+[^\n]{1,75}?(?:…|\.{3})|[ \t]*(?:\.{3}|…)?)\s*$/im.test(root.innerText)
}

export const waitForContent = async (page, timeout, scope = null) => {
  const end = Date.now() + timeout

  while (await page.evaluate(isBusy, scope)) {
    if (Date.now() >= end) return false

    await page.waitForTimeout(150)
  }

  return true
}

const alertText = (page) => page.locator('[role="alert"]:visible').evaluateAll((nodes) => nodes.map((node) => node.innerText.replace(/\s+/g, ' ').slice(0, 200)))

const focusState = () => {
  const element = document.activeElement

  if (element === document.body) return { label: 'Document', covered: false }

  const rect = element.getBoundingClientRect()
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
  const name = element.getAttribute('aria-label') || element.innerText || element.tagName

  return { label: name.trim().slice(0, 70), covered: Boolean(hit && !element.contains(hit) && !hit.contains(element)) }
}

export const probeInteractions = async (page, view, options) => {
  const results = []
  const failures = watchRequests(page)

  for (const [index, selector] of options.probe.entries()) {
    const initialFailures = failures()
    const control = page.locator(selector)
    const before = await alertText(page)
    const image = view.name + '-step-' + (index + 1) + '.png'
    const openedImage = view.name + '-step-' + (index + 1) + '-opened.png'

    const count = await control.count()

    if (count !== 1) {
      results.push({ stopped: `Probe ${index + 1} matched ${count} controls. This and later steps were skipped.` })
      break
    }

    const label = await control.evaluate((node) => (node.getAttribute('aria-label') || node.innerText || node.tagName).trim().slice(0, 70))

    try {
      await control.click({ timeout: 5000 })
    } catch {
      results.push({ stopped: `Probe ${index + 1} could not confirm the click. Verify the page before retrying. Later steps were skipped.` })
      break
    }

    await page.waitForTimeout(Math.max(300, Number(options.settle)))
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {})

    const settled = await waitForContent(page, options.readyTimeout)
    const after = await alertText(page)
    const changed = JSON.stringify(before) !== JSON.stringify(after)
    const focus = await page.evaluate(focusState)

    await page.screenshot({ path: join(options.out, openedImage) })
    await page.keyboard.press('Tab')
    await page.waitForTimeout(200)

    const next = await page.evaluate(focusState)
    const errors = Object.entries(failures()).map(([status, count]) => [status, count - (initialFailures[status] ?? 0)])

    await page.screenshot({ path: join(options.out, image) })
    results.push({
      label,
      image,
      openedImage,
      settled,
      focus,
      next,
      alerts: changed ? { before, after } : null,
      unchangedAlerts: changed ? [] : after,
      failures: Object.fromEntries(errors.filter(([, count]) => count > 0)),
    })

    if (!settled) break
  }

  return results
}
