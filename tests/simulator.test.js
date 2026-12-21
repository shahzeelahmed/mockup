import { expect, test } from 'bun:test'
import { chromium } from 'playwright-core'
import { fixtureFetch } from '../simulator/fixtures.js'
import { normalizeAudit } from '../audit/library.js'
import { reviewGuide } from '../audit/review.js'

const images = '/api/v2/method/central.api.images.list_images?offering=pilot'

test('only local catalog reads can return simulated data', async () => {
  const log = []
  const read = fixtureFetch('retry', (name, status) => log.push([name, status]))

  expect((await read('https://central.localhost' + images)).status).toBe(403)
  expect((await read(images, { method: 'POST' })).status).toBe(403)
  expect((await read('/api/method/central.api.servers.create')).status).toBe(403)
  expect((await read(images)).status).toBe(417)
  expect((await (await read(images)).json()).data.items.length).toBe(2)
  const price = await read('/api/method/central.api.servers.public_ipv4_pricing?region=paris')

  expect((await price.json()).message).toEqual({ rate: 2, currency: 'USD' })
  expect(log.map((item) => item[1])).toEqual([403, 403, 403, 417, 200, 200])

  await expect(fixtureFetch('offline', () => {})(images)).rejects.toThrow('Failed to fetch')
})

test('the route alone never selects a simulator or changes review guidance', () => {
  const guide = (target) => reviewGuide([{ audit: { target }, views: [], file: 'audit.json' }], 'today')

  expect(guide('/dashboard/servers/new/')).toEqual(guide('/dashboard/billing'))
  expect(normalizeAudit({ target: '/dashboard/servers/new', title: 'Other app' }).simulator).toBeUndefined()
})

const gallery = Bun.file(import.meta.dir + '/../gallery.html')
const simulator = Bun.file(import.meta.dir + '/../.dist/new-server.simulator.txt')

test.skipIf(!await simulator.exists() || !await gallery.exists())('replay uses the rendered form, preserves state on resize and intercepts actions', async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
  const preview = { state: 'retry', anchor: 'retry', width: 390, theme: 'dark' }
  const sample = normalizeAudit({
    target: '/dashboard/servers/new',
    title: 'New server',
    screens: [{ image: 'screen-1.png', caption: 'Saved', markers: [{ finding: 2, x: 50, y: 50 }] }],
    findings: [{ title: 'Image recovery', priority: 2, check: 'Contrast', tags: ['frappe-ui'], preview }, { title: 'Static evidence', priority: 3 }],
  })
  const reports = [{ ...sample, slug: 'test-server' }]
  const html = (await gallery.text()).replace('/* AUDITS_DATA */ []', JSON.stringify(reports))
  const unexpected = []
  const errors = []
  const root = 'http://gallery.invalid'
  const frame = page.frameLocator('iframe')
  const field = frame.locator('input[maxlength]')
  const control = (name) => page.getByLabel(name, { exact: true })
  const viewport = () => field.evaluate((node) => [node.ownerDocument.defaultView.innerWidth, node.ownerDocument.documentElement.dataset.theme])

  page.setDefaultTimeout(5000)
  page.on('pageerror', (error) => errors.push(error.message))

  try {
    await page.route('**/*', async (route) => {
      const url = route.request().url()

      if (new URL(url).pathname === '/audits/test-server') return route.fulfill({ contentType: 'text/html', body: html })
      if (url === root + '/.dist/new-server.simulator.txt') return route.fulfill({ contentType: 'text/plain', body: await simulator.text() })
      if (url === root + '/audits/test-server/screen-1.png' && new URL(page.url()).pathname === '/audits') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="220" />' })
      if (url === root + '/fonts/Inter.var.woff2') return route.fulfill({ path: import.meta.dir + '/../fonts/Inter.var.woff2' })

      unexpected.push(url.slice(0, 150))
      return route.abort()
    })

    await page.goto(root + '/audits/test-server')
    await frame.getByRole('button', { name: 'Retry images' }).waitFor()
    expect(await page.locator('.audit-shot, .audit-view img').count()).toBe(0)
    await page.getByRole('button', { name: 'Report', exact: true }).click()
    expect(await page.locator('#finding-1 .finding-badges').innerText()).toContain('ui-design: contrast')
    expect(await page.locator('.audit-shot, .audit-view img').count()).toBe(0)
    await page.getByText('Replay finding').click()
    const pin = page.locator('.sim-frame .sim-pin').filter({ hasText: /^1$/ })
    const elsewhere = page.locator('.sim-other .sim-pin')

    await pin.hover()
    await page.locator('.audit-hovercard').getByText('Image recovery').waitFor()

    expect(await page.locator('.audit-hovercard .finding-badges').innerText()).toContain('frappe-ui')

    await page.getByRole('button', { name: /^Checklist, \d of 6 pass$/ }).hover()
    await page.locator('.live-check').nth(5).waitFor()
    await page.locator('.live-checklist-status').waitFor({ state: 'detached' })

    expect(await page.locator('.live-checklist .live-check').allInnerTexts()).toEqual(['Spacing', 'Typography', 'Contrast', 'Alignment', 'Fit', 'Repetition'].map((name) => expect.stringContaining(name)))

    const controls = await page.locator('.sim-tools').boundingBox()
    const stage = await page.locator('.sim-stage').boundingBox()
    const inspector = await page.locator('.sim-inspector').boundingBox()

    const header = await page.locator('.workspace-header').boundingBox()

    expect(header).toMatchObject({ x: 16, y: 16, width: 1408 })
    expect(controls.y).toBeLessThan(stage.y)
    expect(inspector.x).toBeGreaterThanOrEqual(stage.x + stage.width)
    expect(await page.locator('.sim-pin').count()).toBe(2)

    expect(await elsewhere.textContent()).toBe('2')
    expect(await frame.locator('header, nav, aside').count()).toBe(0)

    await pin.click()

    expect(await viewport()).toEqual([390, 'dark'])
    expect(await page.locator('iframe').getAttribute('sandbox')).toBe('allow-scripts')

    await field.fill('Demo server')

    const retry = frame.getByRole('button', { name: 'Retry images' })
    const scroller = frame.locator('.scrollbar-none.h-full')
    const finding = page.locator('#live-finding-1')

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await scroller.evaluate((el) => {
      el.style.maxHeight = '200px'
      el.scrollTop = 0
    })

    const outerTop = await page.evaluate(() => {
      window.scrollTo(0, 160)

      return window.scrollY
    })

    await finding.focus()
    await retry.evaluate((node) => new Promise((resolve) => {
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.intersectionRatio < 0.99) return

        observer.disconnect()
        resolve()
      }, { threshold: 0.99 })

      observer.observe(node)
    }))

    const position = await scroller.evaluate((el) => el.scrollTop)

    expect(position).toBeGreaterThan(0)
    expect(await page.evaluate(() => window.scrollY)).toBe(outerTop)
    await finding.click()
    expect(await field.inputValue()).toBe('Demo server')
    expect(await scroller.evaluate((el) => el.scrollTop)).toBe(position)
    expect(await page.evaluate(() => window.scrollY)).toBe(outerTop)

    await page.evaluate(() => window.scrollTo(0, 0))
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await scroller.evaluate((el) => el.style.removeProperty('max-height'))
    await retry.click()
    await frame.getByText('Starter', { exact: true }).first().waitFor()
    await control('Resize viewport').press('Shift+ArrowRight')

    expect(await viewport()).toEqual([400, 'dark'])

    await control('Width in pixels').fill('1245')
    await control('Width in pixels').press('Enter')
    await control('Preview theme: dark').click()
    await frame.locator('html[data-theme=light]').waitFor({ state: 'attached' })

    await page.getByRole('button', { name: /^Checklist/ }).hover()
    await page.locator('.live-checklist-status').waitFor({ state: 'detached' })

    expect(await viewport()).toEqual([1245, 'light'])
    expect(await field.inputValue()).toBe('Demo server')

    const starter = frame.getByRole('radio', { name: /^Starter/ })
    const growth = frame.getByRole('radio', { name: /^Growth/ })
    const address = frame.getByText(/Public IPv4 address/)
    const total = frame.locator('.vt-server-summary p.tabular-nums')

    await starter.click()
    await starter.press('ArrowRight')
    await frame.getByRole('radio', { name: /^Growth/, checked: true }).waitFor()
    expect(await growth.isChecked()).toBe(true)
    expect(await total.innerText()).toContain('$24/mo')
    await address.click()
    expect(await total.innerText()).toContain('$26/mo')
    await address.click()
    expect(await total.innerText()).toContain('$24/mo')
    expect(await frame.locator('.create-button').count()).toBe(1)
    await frame.locator('.create-button').click()
    await page.getByText('Simulation only. No changes were made.').waitFor()
    await control('Simulated state').click()
    await page.getByRole('option', { name: /Region unavailable/ }).click()
    await frame.getByRole('button', { name: 'Retry images' }).waitFor()
    await pin.hover()
    await page.locator('.audit-hovercard').getByText(/Replay.*390px/).waitFor()
    await pin.click()
    await frame.getByRole('button', { name: 'Retry images' }).waitFor()

    expect(await viewport()).toEqual([390, 'light'])
    expect(new URL(page.url()).searchParams.get('finding')).toBe('1')
    expect(new URL(page.url()).searchParams.get('theme')).toBe('light')

    await page.reload()
    await frame.getByRole('button', { name: 'Retry images' }).waitFor()
    expect(await viewport()).toEqual([390, 'light'])

    await control('Simulated state').click()
    await page.getByRole('option', { name: /Region unavailable/ }).click()
    await page.getByRole('button', { name: /^Checklist/ }).hover()
    await page.locator('.live-checklist-status').waitFor({ state: 'detached' })
    await page.evaluate((top) => window.scrollTo(0, top), outerTop)
    await finding.click()
    await page.getByRole('button', { name: /^Checklist/ }).hover()
    await page.locator('.live-checklist-status').waitFor({ state: 'detached' })
    await frame.getByRole('button', { name: 'Retry images' }).waitFor()
    expect(await page.evaluate(() => window.scrollY)).toBe(outerTop)
    expect(await viewport()).toEqual([390, 'light'])

    await elsewhere.filter({ hasText: /^2$/ }).click()
    await page.locator('#live-finding-2.chosen').waitFor()
    expect(await viewport()).toEqual([390, 'light'])
    await control('Back to audits').click()
    await page.locator('.audit-card-link').waitFor()
    expect(await page.locator('.audit-card img').count()).toBe(1)
    await page.locator('.audit-card img').evaluate((img) => img.decode())
    await page.locator('.audit-card-link').click()
    await frame.getByRole('button', { name: 'Retry images' }).waitFor()
    expect(await page.locator('.sim-finding').count()).toBe(2)
    expect(unexpected).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 30000)
