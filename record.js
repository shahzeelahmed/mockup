import { chromium } from 'playwright-core'
import { mkdir, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'
import { parseArgs } from 'node:util'
import { profiles } from './audit-scenarios.js'

const root = import.meta.dir
const dashboard = process.env.CENTRAL_DASHBOARD || join(homedir(), 'pilot/benches/test-bench/apps/central/dashboard')
const folder = join(root, 'simulator/recorded')
const isData = (request) => ['fetch', 'xhr'].includes(request.resourceType()) && !request.url().includes('/socket.io/')

const unwrap = (body) => body && typeof body === 'object' && !Array.isArray(body) && ('data' in body || 'message' in body) ? body.data ?? body.message : body

export const isThin = (body) => {
  const value = unwrap(body)
  const isBlank = (item) => item == null || item === 0 || item === false || (Array.isArray(item) && !item.length) || (typeof item === 'object' && !Array.isArray(item) && !Object.keys(item).length)

  if (isBlank(value) || value === '') return true
  if (Array.isArray(value) || typeof value !== 'object') return false

  return Object.values(value).every((item) => typeof item === 'string' || isBlank(item))
}

const routeInfo = () => {
  const app = [document.querySelector('#app'), ...document.body.children].find((node) => node?.__vue_app__)?.__vue_app__
  const router = app?.config.globalProperties.$router
  const route = router?.currentRoute.value
  const record = route?.matched.at(-1)

  if (!record) return null

  const name = typeof record.name === 'string' ? record.name : undefined

  return {
    file: record.components?.default?.__file ?? null,
    path: record.path,
    name,
    fullPath: route.fullPath,
    title: route.meta?.title || document.title,
    names: [...new Set(router.getRoutes().map((item) => item.name))].filter((item) => typeof item === 'string' && item !== name),
  }
}

const isRouted = () => {
  const app = [document.querySelector('#app'), ...document.body.children].find((node) => node?.__vue_app__)?.__vue_app__
  const component = app?.config.globalProperties.$router?.currentRoute.value.matched.at(-1)?.components?.default

  return Boolean(component) && typeof component !== 'function'
}

const waitForQuiet = async (page, pending) => {
  const start = Date.now()
  let quietSince = Date.now()

  while (Date.now() - start < 20000) {
    if (pending.size) quietSince = Date.now()
    else if (Date.now() - quietSince > 1000) return true

    await page.waitForTimeout(100)
  }

  return false
}

export const recordPage = async (context, url, { wait } = {}) => {
  const origin = new URL(url).origin
  const pending = new Set()
  const reading = []
  const replies = new Map()
  const blocked = new Set()

  await context.route('**/*', (route) => {
    const request = route.request()

    const address = new URL(request.url())

    if (request.method() === 'GET') return route.fallback()
    if (address.origin === origin) blocked.add(request.method() + ' ' + address.pathname)

    return route.abort()
  })

  const page = await context.newPage()

  page.on('request', (request) => isData(request) && pending.add(request))
  page.on('requestfinished', (request) => pending.delete(request))
  page.on('requestfailed', (request) => pending.delete(request))
  page.on('response', (response) => {
    const request = response.request()
    const address = new URL(response.url())

    if (!isData(request) || request.method() !== 'GET' || address.origin !== origin || !/json/.test(response.headers()['content-type'] ?? '')) return

    reading.push(response.json().then((body) => replies.set(address.pathname + address.search, { path: address.pathname, query: address.search, status: response.status(), body }), () => {}))
  })

  await page.goto(url)

  await page.waitForFunction(isRouted, null, { timeout: 30000 })

  if (wait) await page.waitForSelector(wait, { timeout: 20000 })

  const settled = await waitForQuiet(page, pending)

  await Promise.all(reading)

  const info = await page.evaluate(routeInfo)

  await page.close()

  return { info, settled, replies: [...replies.values()], blocked: [...blocked] }
}

const openPreview = async (browser, id, run) => {
  const html = await Bun.file(join(root, '.dist', id + '.simulator.txt')).text()
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark', serviceWorkers: 'block' })

  try {
    await context.route('**/*', (route) => route.request().url() === 'https://preview.invalid/'
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html.replaceAll('__SCENARIO__', 'recorded').replaceAll('__THEME__', 'dark') })
      : route.abort())
    await context.addInitScript(() => {
      window.postMessage = (message) => {
        if (message?.type === 'layout') window.__boxes = message.value.boxes
      }
    })

    const page = await context.newPage()

    await page.goto('https://preview.invalid/')
    await page.waitForFunction(() => Object.keys(window.__boxes ?? {}).length, null, { timeout: 20000 })
    await page.waitForTimeout(1500)

    return await run(page)
  } finally {
    await context.close()
  }
}

const clickEverything = async (page) => {
  const selector = 'button, [role="radio"], [role="tab"], [role="combobox"]'
  const count = await page.locator(selector).count()

  for (let index = 0; index < count; index++) {
    const node = page.locator(selector).nth(index)
    const isOpen = await node.evaluate((element) => element.checkVisibility() && !element.closest('[role="dialog"], aside')).catch(() => false)

    if (!isOpen) continue

    await node.click({ timeout: 1500 }).catch(() => {})
    await page.waitForTimeout(700)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
  }

  return page.evaluate(() => window.__misses ?? [])
}

const buildPreview = async (id) => {
  const child = Bun.spawn(['bun', '--smol', 'build-simulator.js', id], { cwd: root, env: { ...process.env, RAYON_NUM_THREADS: '2' }, stdout: 'ignore', stderr: 'inherit' })

  if (await child.exited) throw new Error('Could not build the preview for ' + id + '.')
}

const writeIndex = async () => {
  const names = (await readdir(folder, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
  const present = []

  for (const name of names) if (await Bun.file(join(folder, name, 'profile.json')).exists()) present.push(name)

  const lines = present.map((name, index) => `import profile${index} from './${name}/profile.json'`)

  await Bun.write(join(folder, 'index.js'), [...lines, ...(lines.length ? [''] : []), `export default [${present.map((_, index) => 'profile' + index).join(', ')}]`, ''].join('\n'))
}

const nameOf = (path) => path.split(/[/.]/).pop()

const coverageOf = (replies) => ({
  thin: [...new Set(replies.filter((reply) => reply.status < 400 && isThin(reply.body)).map((reply) => nameOf(reply.path)))],
  failed: [...new Set(replies.filter((reply) => reply.status >= 400).map((reply) => nameOf(reply.path) + ' · ' + reply.status))],
})

const profileFor = (id, url, { info, replies, blocked }) => ({
  id,
  title: info.title + ' · recorded',
  target: new URL(url).pathname.replace(/\/+$/, ''),
  template: id + '.simulator.txt',
  folder: 'simulator/recorded/' + id,
  mock: [],
  component: '@/' + relative(join(dashboard, 'src'), info.file),
  route: { path: info.path, name: info.name, fullPath: info.fullPath, names: info.names },
  recorded: new Date().toISOString().slice(0, 10),
  initial: 'recorded',
  beside: [],
  anchors: [],
  views: ['dark-1440', 'light-390'],
  states: [
    { value: 'recorded', label: 'Recorded data', description: 'The replies the page got when it was recorded.' },
    { value: 'loading', label: 'Slow replies · 6s', description: 'Every request takes six seconds.' },
  ],
  requests: {},
  ...coverageOf(replies),
  blocked,
})

export const saveRecording = async (id, url, recording) => {
  const { info } = recording

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new Error('Use a kebab-case id, such as billing-live.')
  if (profiles.some((item) => item.id === id && !item.component)) throw new Error(id + ' is a hand-made preview. Pick another id.')
  if (!info) throw new Error('No Vue router found on the page. Open a page of the dashboard dev server.')
  if (!info.file) throw new Error('The page component has no source path. Record from the dev server, not a production build.')
  if (relative(join(dashboard, 'src'), info.file).startsWith('..')) throw new Error('The page component is outside ' + join(dashboard, 'src') + '.')

  const profile = profileFor(id, url, recording)
  const target = join(folder, id)

  await mkdir(target, { recursive: true })
  await Bun.write(join(target, 'recording.json'), JSON.stringify({ url: new URL(url).pathname, replies: recording.replies }, null, 2) + '\n')
  await Bun.write(join(target, 'profile.json'), JSON.stringify(profile, null, 2) + '\n')
  await writeIndex()

  return profile
}

export const finishRecording = async (browser, profile, read) => {
  const target = join(folder, profile.id)
  const recording = await Bun.file(join(target, 'recording.json')).json()
  const asked = new Set(recording.replies.map((reply) => reply.path + reply.query))

  await buildPreview(profile.id)

  for (const round of [1, 2]) {
    const fresh = (await openPreview(browser, profile.id, clickEverything)).filter((path) => !asked.has(path))

    if (!fresh.length) break

    for (const path of fresh) {
      const address = new URL(path, 'https://simulation.invalid')
      const reply = await read(path)

      asked.add(path)

      if (reply) recording.replies.push({ path: address.pathname, query: address.search, ...reply })
    }

    await Bun.write(join(target, 'recording.json'), JSON.stringify(recording, null, 2) + '\n')
    await buildPreview(profile.id)
  }

  const anchors = await openPreview(browser, profile.id, (page) => page.evaluate(() => Object.keys(window.__boxes)))
  const done = { ...profile, ...coverageOf(recording.replies), anchors }

  await Bun.write(join(target, 'profile.json'), JSON.stringify(done, null, 2) + '\n')
  await buildPreview(profile.id)

  return { ...done, replies: recording.replies.length }
}

export const liveReader = (context, url) => async (path) => {
  const response = await context.request.get(new URL(url).origin + path)

  if (!/json/.test(response.headers()['content-type'] ?? '')) return null

  return { status: response.status(), body: await response.json() }
}

const cookiesFor = (url, pairs) => pairs.map((pair) => {
  const [name, ...rest] = pair.split('=')

  return { name, value: rest.join('='), url: new URL(url).origin }
})

if (import.meta.main) {
  const { values, positionals } = parseArgs({ args: Bun.argv.slice(2), allowPositionals: true, options: { id: { type: 'string' }, cookie: { type: 'string', multiple: true }, wait: { type: 'string' } } })
  const [url] = positionals

  if (!url) throw new Error('Usage: bun record.js <dashboard page url> [--id name] [--wait selector] [--cookie name=value]')

  const id = values.id ?? new URL(url).pathname.replace(/^\/(dashboard\/)?/, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() + '-recorded'
  const browser = await chromium.launch()

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })

    await context.addCookies(cookiesFor(url, values.cookie ?? []))

    const recording = await recordPage(context, url, { wait: values.wait })
    const profile = await finishRecording(browser, await saveRecording(id, url, recording), liveReader(context, url))

    await context.close()
    console.log(`Recorded ${profile.replies} replies from ${profile.target} as ${profile.id}.`)
    console.log(`Run: bun audit.js --simulator ${profile.id} --out <dir>`)

    if (!recording.settled) console.log('The page kept loading for 20s. Check the recording before you trust it.')
    if (profile.thin.length) console.log('Empty replies, so their filled state is not tested: ' + profile.thin.join(', '))
    if (profile.blocked.length) console.log('Writes blocked while recording: ' + profile.blocked.join(', '))
  } finally {
    await browser.close()
  }
}
