import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $ } from 'bun'

import { comparison } from '../audit/comparison.js'
import { finishReview, startReview } from '../audit/decisions.js'

const profile = { id: 'demo', initial: 'ready', anchors: ['bill'], states: [{ value: 'ready' }] }
const page = (isFixed) => `<!doctype html><html data-theme="__THEME__"><body>
<section><h2>Bill</h2><p id="bill"></p><p id="wallet"></p><p id="limit"></p>
<button id="open">Set limit</button></section>
<section><h2>Payments</h2><p id="card"></p><p id="methods"></p><button class="credit" data-amount="2500">Add credit</button></section>
<section><h2>Wallet</h2><button class="credit" data-amount="${isFixed ? 2500 : 2900}">Add credit</button></section>
<p role="alert" id="warning">Payment is late</p>
<section><h2>Images</h2><fieldset role="radiogroup" aria-label="Type"><button role="radio" aria-checked="true">System</button><button role="radio" aria-checked="false" id="apps">Apps</button></fieldset><p role="alert" id="own">System images are missing</p></section>
<aside hidden style="position:fixed;right:0;top:0;width:300px;height:200px"><label>Limit <input type="number"></label><button id="save">Save</button></aside>
<script>
const isFixed = ${isFixed}
const replies = { get_bill: { total: 25 }, get_limit: { total: 40 }, get_methods: [], get_cards: [{ label: 'Visa 4242', status: 'Active' }] }
window.fetch = async (url) => { await new Promise((done) => setTimeout(done, 20)); return Response.json(replies[url.split('/').pop()] ?? { total: 0 }) }
const load = async (id, name) => {
  const reply = await fetch('/api/method/' + name)
  const node = document.getElementById(id)
  node.textContent = !reply.ok && (isFixed || id === 'limit') ? 'Could not load. Retry' : '₹' + ((await reply.json()).total ?? 0) + '.00'
}
const showCards = async () => {
  const reply = await fetch('/api/method/get_cards')
  const node = document.getElementById('card')

  if (!reply.ok) return node.textContent = 'Could not load cards. Retry'

  const cards = await reply.json()
  const card = cards.find((item) => item.status === 'Active') ?? cards[0]

  node.textContent = card.label + (isFixed && card.status !== 'Active' ? ' · ' + card.status : '')
}
const showMethods = async () => {
  const reply = await fetch('/api/method/get_methods')
  const node = document.getElementById('methods')

  if (!reply.ok) return node.textContent = isFixed ? 'Could not load methods. Retry' : 'None saved'

  const methods = await reply.json()

  node.textContent = methods.length ? methods.map((item) => item.label).join(', ') : 'None saved'
}
const panel = document.querySelector('aside')
const opener = document.getElementById('open')
const input = document.querySelector('input')
let last = opener
const show = (button, amount) => { last = button; input.value = amount; panel.hidden = false; if (isFixed) input.focus() }
opener.onclick = () => show(opener, '')
for (const button of document.querySelectorAll('.credit')) button.onclick = () => show(button, button.dataset.amount)
input.oninput = () => { if (isFixed) document.getElementById('save').disabled = !(Number(input.value) >= 1) }
document.onkeydown = (event) => { if (isFixed && event.key === 'Escape') { panel.hidden = true; last.focus() } }
document.getElementById('apps').onclick = () => {
  document.getElementById('own').textContent = 'Apps are missing'
  if (!isFixed) document.getElementById('warning').textContent = 'Payment is open'
}
load('bill', 'get_bill')
load('wallet', 'get_wallet')
load('limit', 'get_limit')
showCards()
showMethods()
postMessage({ type: 'layout', value: { boxes: { bill: { x: 0, y: 0, width: 200, height: 200 } } } }, '*')
postMessage({ type: 'ready' }, '*')
</script></body></html>`

const runner = `
import { chromium } from 'playwright-core'
import { sweepPage } from '${import.meta.dir}/../audit/sweep.js'

const { profile, pages } = await Bun.file(process.env.SWEEP_INPUT).json()
const browser = await chromium.launch()

try {
  const results = await Promise.all(pages.map((html) => sweepPage(browser, { profile, html }, process.env.SWEEP_OUT)))

  await Bun.write(process.env.SWEEP_OUT + '/results.json', JSON.stringify(results))
} finally {
  await browser.close()
}
`

test('the sweep reports the same faults every run and clears them once they are fixed', async () => {
  const out = await mkdtemp(join(tmpdir(), 'sweep-'))

  try {
    await Bun.write(out + '/input.json', JSON.stringify({ profile, pages: [page(false), page(false), page(true)] }))
    await $`bun -e ${runner}`.cwd(import.meta.dir + '/..').env({ ...process.env, SWEEP_INPUT: out + '/input.json', SWEEP_OUT: out }).quiet()

    const [broken, again, fixed] = await Bun.file(out + '/results.json').json()
    const rules = broken.findings.map((item) => item.rule)

    expect(again.findings).toEqual(broken.findings)
    expect(rules).toContain('failed-read/get_bill')
    expect(rules).toContain('choice-changes-alert')
    expect(fixed.findings.map((item) => item.rule)).not.toContain('choice-changes-alert')
    expect(rules).toContain('failed-read/get_wallet')
    expect(rules).toContain('failed-read/get_methods')
    expect(rules).toContain('status-ignored/get_cards')
    expect(rules).toContain('action-prefill')
    expect(fixed.findings.map((item) => item.rule)).not.toContain('status-ignored/get_cards')
    expect(rules).toContain('panel-keyboard')
    expect(rules).toContain('number-limits/set-limit')
    expect(broken.passed).toContain('failed-read/get_limit')
    expect(broken.findings[0].preview).toEqual({ state: 'ready', anchor: 'bill', width: 1440, theme: 'dark' })

    for (const rule of ['failed-read/get_bill', 'failed-read/get_wallet', 'failed-read/get_methods', 'action-prefill', 'panel-keyboard', 'number-limits/set-limit']) expect(fixed.passed).toContain(rule)
  } finally {
    await rm(out, { recursive: true, force: true })
  }
}, 60000)

test('a re-audit marks fixed, remaining and new findings from the same checks', () => {
  const report = (tool, decisions, findings) => ({ app: 'A', target: '/a', findings, coverage: { decisions, protocol: { views: [], tasks: [], gaps: [], simulation: { tool, cases: [] } } } })
  const row = (rule, finding = 1) => ({ rule, decision: 'keep', finding, measure: 'Measured', reason: '' })
  const before = report('a', [row('one'), row('two', 2)], [{ title: 'One', rule: 'one' }, { title: 'Two', rule: 'two' }, { title: 'Seen by eye' }])
  const after = report('a', [row('two'), row('three', 2)], [{ title: 'Two', rule: 'two' }, { title: 'Three', rule: 'three' }])
  const result = comparison('v1', 'v2', before, after)

  expect(result.previous.map((item) => item.status)).toEqual(['resolved', 'persistent', 'unverified'])
  expect(result.previous[1].links).toEqual([1])
  expect(result.findings.map((item) => item.origin.split('.')[0])).toEqual(['Reported before', 'New'])

  after.coverage.protocol.simulation.tool = 'b'
  expect(comparison('v1', 'v2', before, after).findings[1].origin).toContain('tool changed')
})

test('measured P1 rows are fixed and a reviewer needs proof to add one', async () => {
  const out = await mkdtemp(join(tmpdir(), 'lock-'))
  const row = (rule, priority) => ({ rule, priority, title: rule, check: 'States', measure: 'Measured ' + rule, fix: 'Fix ' + rule, simulated: true })
  const draft = {
    title: 'A', target: '/a', method: '', notChecked: '', summary: [], screens: [], findings: [row('red', 1), row('amber', 2)],
    checks: [{ name: 'States', verdict: 'fail', measure: 'Measured', findings: [1, 2] }],
    capture: { views: [], pending: [], simulation: { tool: 'a', cases: [] } },
  }

  try {
    await Bun.write(out + '/draft.json', JSON.stringify(draft))

    const review = await startReview(out + '/review.json', [out + '/draft.json'])
    const [red, amber] = review.findings

    for (const task of review.tasks) Object.assign(task, { status: 'na', evidence: 'Not offered' })

    Object.assign(review.tasks[0], { status: 'issue', findings: [red.id, amber.id, 'mine'] })
    Object.assign(amber, { decision: 'keep', priority: 1 })
    Object.assign(red, { decision: 'merge', into: amber.id, reason: 'Same cause' })
    review.findings.push({ id: 'mine', priority: 1, title: 'Mine', check: 'States', measure: 'Seen', fix: 'Fix it' })
    review.checks[0].findings.push('mine')

    await expect(finishReview(review)).rejects.toThrow('stays in every report')
    Object.assign(red, { decision: 'keep', priority: 3, title: 'Minor', dispute: 'The reply was empty.' })

    await expect(finishReview(review)).rejects.toThrow('needs proof')
    Object.assign(review.findings.at(-1), { rule: 'red', proof: { steps: 'Click Pay now.', saw: 'It charged twice.' } })

    const { findings } = await finishReview(review)

    expect(findings.map((item) => item.priority)).toEqual([1, 2, 1])
    expect(findings[0].title).toBe('red')
    expect(findings[0].measure).toContain('Disputed by the reviewer · The reply was empty.')
    expect(findings[2].tags).toEqual(['Found by AI, not measured'])
    expect(findings[2].proof.saw).toBe('It charged twice.')
    expect(findings[2].rule).toBeUndefined()
  } finally {
    await rm(out, { recursive: true, force: true })
  }
})
