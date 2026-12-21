import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { $ } from 'bun'
import { comparePublished, comparison, verifyComparison } from '../audit/comparison.js'
import { startReview } from '../audit/decisions.js'
import { recordCapture, protocolFor } from '../audit/protocol.js'
import { buildAudit } from '../audit/rules.js'
import { normalizeAudit, saveAudit } from '../audit/library.js'

const view = {
  name: 'light-390', theme: 'light', width: 390, settled: true, failures: {}, viewport: { width: 390, height: 844 },
  page: { width: 390, height: 844 }, scrollWidth: 390, texts: [], controls: [], clipped: [], boxes: [], rows: [],
}
const draft = () => {
  const audit = buildAudit([view], { title: 'Example', target: '/example' })

  audit.screens = []
  recordCapture(audit, [view], [])
  return audit
}

test('browser reviews preserve manual checks, evidence, gaps and links across reordering and transfer', async () => {
  const root = await mkdtemp(join(tmpdir(), 'protocol-'))

  try {
    const original = draft()

    await Bun.write(root + '/draft.json', JSON.stringify(original))

    const review = await startReview(root + '/review.json', [root + '/draft.json'])
    const save = () => saveAudit(root, 'first', review)

    await expect(save()).rejects.toThrow('status')

    for (const task of review.tasks) {
      task.status = 'blocked'
      task.evidence = 'Test environment unavailable for ' + task.id
    }

    const last = review.tasks.pop()

    await expect(save()).rejects.toThrow('every review task')
    review.tasks.push(last)

    const keyboard = review.tasks.find(item => item.id === 'keyboard')

    keyboard.status = 'issue'
    keyboard.evidence = 'Tab skips Retry after the request fails.'

    await expect(save()).rejects.toThrow('retained findings')

    review.findings.push({ id: 'retry', priority: 2, title: 'Retry skipped', measure: keyboard.evidence, fix: 'Return focus to Retry.' })
    review.checks.push({ name: 'Keyboard', verdict: 'fail', measure: keyboard.evidence, findings: ['retry'] })
    keyboard.findings = ['retry']
    review.summary = [{ label: 'P2 usability', value: '42' }]
    const saved = await save()

    expect(saved.summary[0].value).toBe('1')
    expect(saved.coverage.protocol.tasks.find(task => task.id === 'keyboard').findings).toEqual([1])
    expect(saved.notChecked).toContain('Standard views absent')
    expect(saved.notChecked).toContain('Test environment unavailable for input')
    expect(JSON.stringify(saved)).not.toContain(root)
    expect((await saveAudit(root, 'second', saved)).coverage).toEqual(saved.coverage)
    await comparePublished(root, 'first', 'second', root + '/compare.json')
    await expect(comparePublished(root, 'first', 'second', root + '/compare.json')).rejects.toThrow('EEXIST')
    const sheet = await Bun.file(root + '/compare.json').json()

    expect(sheet.previous[0].rechecks[0].id).toBe('keyboard')
    expect(sheet.previous[0].status).toBe('unverified')
    await expect(comparePublished(root, 'first', 'second', root + '/compare.json', true)).rejects.toThrow('fresh evidence')
    Object.assign(sheet.previous[0], { status: 'persistent', links: [1], evidence: keyboard.evidence })
    await Bun.write(root + '/compare.json', JSON.stringify(sheet))
    await comparePublished(root, 'first', 'second', root + '/compare.json', true)
    saved.coverage.protocol.tasks.pop()
    await expect(saveAudit(root, 'changed', saved)).rejects.toThrow('every review task')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('only comparable tests can regress and a missing issue never implies a fix', () => {
  const report = (tests, failures) => ({
    ...draft(),
    findings: [{ title: 'Keyboard' }],
    coverage: { protocol: { tasks: [], views: [{ name: view.name, settled: true, failures, checks: [{ name: 'Fit', verdict: 'pass' }] }], simulation: { cases: [{ tests }] } } },
  })
  const before = report([{ key: 'price', pass: true }, { key: 'retry', pass: false }, { key: 'focus', pass: false }], {})
  const after = report([{ key: 'price', pass: false }, { key: 'retry', pass: true }], { 'HTTP 417': 1 })
  const result = comparison('v1', 'v2', before, after)

  expect(result.tests.map(row => row.status)).toEqual(['regressed', 'now passing', 'unverified'])
  expect(result.views[0].status).toBe('unverified')
  expect(result.previous[0].status).toBe('unverified')
  expect(() => comparison('v1', 'v2', before, { ...after, target: '/other' })).toThrow('same app')
  const copy = structuredClone(result)

  copy.previous[0].evidence = 'Missing permission.'
  expect(verifyComparison(result, copy).counts.unverified).toBe(1)
  copy.previous[0].status = 'partial'
  copy.previous[0].links = [2]
  expect(() => verifyComparison(result, copy)).toThrow('Invalid current')
  copy.previous[0].links = [1]
  expect(verifyComparison(result, copy).counts.partial).toBe(1)
  copy.current.digest = 'stale'
  expect(() => verifyComparison(result, copy)).toThrow('changed')
})

test('priority counts follow kept findings while unrelated metrics stay untouched', () => {
  const report = normalizeAudit({ title: 'Report', summary: [{ label: 'P3 cleanup', value: 8 }, { label: 'Targets', value: '5/5' }] })

  expect(report.summary.map(row => row.value)).toEqual(['0', '5/5'])
})

test('coalesces identical simulated failures and records missing simulator evidence', async () => {
  const audit = draft()
  const test = { priority: 2, title: 'Recovery', measure: 'No next action', check: 'Content', fix: 'Offer a retry', pass: false }
  const cases = ['a', 'b'].map(id => ({ id, state: 'retry', tests: [], findings: [test] }))

  recordCapture(audit, [view], [], { hash: 'a', cases })
  expect(audit.findings).toHaveLength(1)
  expect(audit.findings[0].measure).toContain('a, b')
  expect(audit.checks.at(-1).findings).toEqual([1])
  const other = structuredClone(audit)

  other.capture.simulation.hash = 'b'
  expect(() => protocolFor([audit, other])).toThrow('builds differ')
  other.capture.simulation = { hash: 'b', cases: [{ id: 'retry-390', state: 'retry', gap: 'No content' }] }
  expect(protocolFor([other]).gaps.join(' ')).toContain('No content')
})

test('identical pages get identical checks on every route and only explicit fixtures add evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'offline-'))
  const requests = []
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
      requests.push(request.method + ' ' + new URL(request.url).pathname)

      return new Response('<h1>Example</h1><button></button>', { headers: { 'content-type': 'text/html' } })
    },
  })
  const origin = 'http://127.0.0.1:' + server.port
  const run = async (name, route, args = []) => {
    const out = root + '/' + name

    await $`bun ${import.meta.dir}/../audit.js ${origin + route} --out ${out} --views dark-390 --settle 0 ${args}`.quiet()

    return startReview(out + '/review.json', [out + '/audit.json'])
  }

  try {
    const first = await run('first', '/dashboard/servers/new')
    const second = await run('second', '/settings')

    expect(await Bun.file(root + '/first/simulation.json').exists()).toBe(false)
    expect(first.tasks).toEqual(second.tasks)
    expect(first.checks).toEqual(second.checks)
    expect(first.findings.length).toBeGreaterThan(0)
    expect(first.findings).toEqual(second.findings)
    expect(first.tasks.map(item => item.id).some(id => id.startsWith('sim-'))).toBe(false)

    const manifest = root + '/fixtures.json'
    const states = [{ value: 'dialog' }, { value: 'absent', wait: '#missing' }]

    await Bun.write(manifest, JSON.stringify({ template: 'demo.html', views: ['light-1024'], states }))
    await Bun.write(root + '/demo.html', '<div role="alert">__SCENARIO__ __THEME__</div><button></button><img src="' + origin + '/blocked">')

    const review = await run('custom', '/settings', ['--fixtures', manifest, '--ready-timeout', '300'])
    const capture = await Bun.file(root + '/custom/simulation.json').json()
    const [dialog, absent] = capture.cases

    expect(requests).toEqual(['GET /dashboard/servers/new', 'GET /settings', 'GET /settings'])
    expect(review.tasks.slice(first.tasks.length).map(task => task.id)).toEqual(['sim-dialog', 'sim-absent'])
    expect(dialog.alerts).toEqual(['dialog light'])
    expect(dialog.tests.map(item => item.key)).toContain('dialog-light-1024/Contrast')
    expect(dialog.tests.some(item => !item.pass)).toBe(true)
    expect(absent.gap).toContain('requested state')
    expect(absent.tests).toEqual([])
    expect(await Bun.file(root + '/custom/fixture-dialog-light-1024.png').exists()).toBe(true)
    expect(review.findings.filter(item => item.simulated).length).toBeGreaterThan(0)

    for (const finding of review.findings.filter(item => item.simulated)) {
      expect(finding.measure).toContain('Simulated · dialog-light-1024')
      expect(finding.measure).not.toContain('dark-390')
    }
  } finally {
    server.stop(true)
    await rm(root, { recursive: true, force: true })
  }
}, 45000)
