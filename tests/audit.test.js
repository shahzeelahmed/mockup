import { expect, test } from 'bun:test'
import { $ } from 'bun'

import { evidenceLines } from '../audit/review.js'
import { auditUrl } from '../audit.js'
import { buildAudit, contrastRatio } from '../audit/rules.js'

const text = (overrides) => ({ text: 'Label', color: [119, 119, 119, 1], background: [255, 255, 255, 1], fontSize: 14, fontWeight: 420, leading: 1.15, lines: 1, tabular: false, disabled: false, left: 20, box: { x: 10, y: 100, width: 100, height: 16 }, ...overrides })

const view = (overrides) => ({ name: 'light-1440', theme: 'light', width: 1440, caption: 'Light', image: 'light.png', viewport: { width: 1440, height: 900 }, page: { width: 1440, height: 1000 }, scrollWidth: 1440, texts: [], controls: [], clipped: [], boxes: [], ...overrides })

test('turns measurements into verdicts, findings and markers', () => {
  const audit = buildAudit([view({ texts: [text({}), text({ color: [20, 20, 20, 1], disabled: true })] })], { title: 'Page' })
  const contrast = audit.checks.find((check) => check.name === 'Contrast')

  expect(contrastRatio([119, 119, 119, 1], [255, 255, 255, 1])).toBe(4.48)
  expect(contrast.verdict).toBe('fail')
  expect(contrast.findings).toEqual([1])
  expect(audit.screens[0].markers[0]).toMatchObject({ finding: 1, y: 10.8 })
  expect(audit.checks.find((check) => check.name === 'Fit').verdict).toBe('pass')
})

test('audits a served page through its inner scroll container', async () => {
  const out = (await $`mktemp -d`.text()).trim()
  const html = `<body style="margin:0;background:#fff;font:14px sans-serif">
    <div style="position:fixed;inset:0;display:flex;flex-direction:column">
      <main style="flex:1;min-height:0;overflow:auto">
        <p style="color:#999;height:1600px">Quiet label</p>
        <button style="height:24px">Go</button>
      </main>
    </div>
    <script>
      const initial = innerHeight
      addEventListener('resize', () => {
        if (innerHeight !== initial) document.body.innerHTML = '<button></button>'
      })
    </script>
  </body>`
  const server = Bun.serve({ port: 0, fetch: () => new Response(html, { headers: { 'content-type': 'text/html' } }) })

  try {
    const { results } = await auditUrl(`http://127.0.0.1:${server.port}/`, { out, views: 'light-1440,light-390', settle: '0' })
    const { audit } = results[0]
    const titles = audit.findings.map((finding) => finding.title)
    const marked = audit.screens[1].markers.map((marker) => titles[marker.finding - 1])

    expect(titles).toContain('1 text nodes under 4.5:1 in light')
    expect(titles).toContain('Touch targets under 44px at 390px')
    expect(marked).toContain('Touch targets under 44px at 390px')
    expect(marked).toContain('1 text nodes under 4.5:1 in light')
    expect(results[0].views.map((row) => row.unnamed)).toEqual([[], []])
    expect(Buffer.from(await Bun.file(`${out}/light-1440.png`).bytes()).readUInt32BE(20)).toBe(results[0].views[0].page.height)
    expect((await Bun.file(`${out}/light-390.png`).arrayBuffer()).byteLength).toBeGreaterThan(0)
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 60000)

test('keeps off-screen variants identifiable and isolates mobile defects and accessible names', async () => {
  const out = (await $`mktemp -d`.text()).trim()
  const html = `<!doctype html><style>
    body,figure{margin:0;background:white;color:black;font:420 14px/1.5 sans-serif}
    figure{content-visibility:auto;min-height:1800px}
    button{width:88px;height:44px}
    @media(max-width:500px){.muted{color:#aaa}.card{overflow:hidden;width:364px}}
  </style>
  <figure><figcaption>Current</figcaption><p>Plan</p><button>Open</button><button>Help</button></figure>
  <figure><figcaption>1 Compact</figcaption><button aria-label="Open" style="display:block;margin-top:1100px"></button></figure>
  <figure><figcaption>2 Budget</figcaption>
    <div class="card"><div style="display:flex;justify-content:space-between;width:710px"><span class="muted">Plan</span><span>Cost</span></div></div>
    <button></button>
  </figure>
  <figure><figcaption>10 Ledger</figcaption><p style="width:710px">Invoice</p></figure>`
  const server = Bun.serve({ port: 0, fetch: () => new Response(html, { headers: { 'content-type': 'text/html' } }) })

  try {
    const url = `http://127.0.0.1:${server.port}/`
    const summary = await $`bun audit.js ${url} --out ${out} --views light-1440,light-390 --settle 0 --variants`.text()
    const views = await Bun.file(`${out}/measurements.json`).json()
    const drafts = await Promise.all([1, 2, 3, 4].map((number) => Bun.file(`${out}/audit-v${number}.json`).json()))
    const [current, compact, budget, ledger] = drafts
    const review = await Bun.file(`${out}/review.md`).text()

    expect(current.title).toContain('Current')
    expect(review).toContain('compared with Current · Help')
    expect(review).toContain('first viewport of Current, below it here · Open')
    expect(summary).toBe(await Bun.file(`${out}/summary.txt`).text())
    expect(summary).toContain('F1 · Current (reference)')
    expect(compact.findings).toEqual([])
    expect(budget.title).toContain('2 Budget')
    expect(views.find((row) => row.label === '2 Budget' && row.width === 390).clipped.map((item) => item.label)).toEqual(['Cost'])
    expect(budget.findings.map((item) => item.check)).toEqual(['Contrast', 'Fit', 'Accessibility'])
    expect(ledger.findings.map((item) => item.title)).toContain('Sideways scroll at 390px')

    for (const [index, result] of drafts.entries()) {
      for (const [number, finding] of result.findings.entries()) {
        const line = summary.split('\n').find((line) => line.includes(`F${index + 1}#${number + 1} `) || line.includes(`F${index + 1}#${number + 1},`))

        expect(line).toContain(finding.title)
        expect(line).toContain(finding.measure)
      }
    }
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 60000)

test('waits for inner scroll content and flags data risks without interacting by default', async () => {
  const out = (await $`mktemp -d`.text()).trim()
  const html = `<!doctype html>
    <meta charset="utf-8">
    <main style="overflow:auto;height:90px">
      <div style="height:400px">
        <button onclick="fetch('/clicked')">Change period</button>
        <button disabled>Unavailable</button>
        <div id="rows">Initial</div>
      </div>
    </main>
    <script>
      fetch('/data?secret=private-value')
      console.warn('[Vue warn]: Component inside <Transition> renders non-element root node that cannot be animated private-detail')
      const observer = new ResizeObserver(() => {
        if (document.querySelector('main').clientHeight === 90) return
        observer.disconnect()
        rows.innerHTML = '<p>Loading product options…</p>'
        setTimeout(() => {
          rows.innerHTML = '<p>Due</p><p>20 Mar 2001</p><ul><li>Storage 0% $10.00</li></ul><p style="width:40px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Long region name</p>'
        }, 480)
      })
      observer.observe(document.querySelector('main'))
    </script>`
  let clicked = false
  const server = Bun.serve({
    port: 0,
    fetch: (request) => {
      const path = new URL(request.url).pathname

      if (path === '/clicked') clicked = true
      if (path === '/data') return new Response('private-response', { status: 503 })

      return new Response(html, { headers: { 'content-type': 'text/html' } })
    },
  })

  try {
    const { results, review, summary } = await auditUrl(`http://127.0.0.1:${server.port}/`, { out, views: 'light-390', settle: '0' })
    const guide = await Bun.file(review).text()
    const [capture] = results[0].views

    expect(capture.settled).toBe(true)
    expect(capture.truncated[0].label).toBe('Long region name')
    expect(await Bun.file(capture.viewportImage).exists()).toBe(true)
    expect(summary).toContain('HTTP 503')
    expect(summary).toContain('Transition root cannot animate')
    expect(results[0].audit.method).toContain('HTTP 503')
    expect(summary).toContain('1 of 1 controls')
    expect(guide).toContain('positive amounts displayed as 0%')
    expect(guide).toContain('Due 20 Mar 2001')
    expect(guide + summary + JSON.stringify(capture)).not.toContain('private-')
    expect(clicked).toBe(false)
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 30000)

test('records alert changes and keyboard focus hidden by an overlay during explicit probes', async () => {
  const out = (await $`mktemp -d`.text()).trim()
  const html = `<!doctype html><div role="alert">Overdue</div>
    <button id="switch" onclick="document.querySelector('[role=alert]').innerText='Outstanding';document.querySelector('aside').hidden=false">3M</button>
    <button>Behind overlay</button>
    <aside hidden style="position:fixed;inset:0;background:white"><button>Close</button></aside>`
  const server = Bun.serve({ port: 0, fetch: () => new Response(html, { headers: { 'content-type': 'text/html' } }) })

  try {
    const { results, summary } = await auditUrl(`http://127.0.0.1:${server.port}/`, { out, views: 'dark-390', settle: '0', probe: ['#switch', 'button', '#switch'] })
    const [capture] = results[0].views
    const [step] = capture.probes

    expect(capture.alerts).toEqual(['Overdue'])
    expect(step.alerts.after).toEqual(['Outstanding'])
    expect(step.next).toEqual({ label: 'Behind overlay', covered: true })
    expect(summary).toContain('Check covered focus.')
    expect(summary).toContain('Probe 2 matched 3 controls')
    expect(capture.probes).toHaveLength(2)
    expect(await Bun.file(out + '/' + step.image).exists()).toBe(true)
    expect(await Bun.file(out + '/' + step.openedImage).exists()).toBe(true)
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 30000)

test('marks an unfinished load without blaming the spinner for a motion defect', () => {
  const audit = buildAudit([view({ settled: false, looping: [{ label: 'Spinner' }] })], { title: 'Page' })

  expect(audit.findings.map((item) => item.title)).toEqual(['Unfinished capture'])
  expect(audit.checks.find((item) => item.name === 'Accessibility').verdict).toBe('mixed')
})

test('distinguishes broken form controls from labelled inputs, native radios and roving tab stops', async () => {
  const out = (await $`mktemp -d`.text()).trim()
  const html = `<!doctype html>
    <style>
      input {background:white}
      input::placeholder {color:#aaa}
      .clean input::placeholder {color:#333}
    </style>
    <figure>
      <figcaption>Current</figcaption>
      <input placeholder="Destination" required aria-describedby="missing">
      <div role="radiogroup" aria-label="Delivery">
        <button role="radio" aria-checked="true">Standard</button>
        <button role="radio" aria-checked="true">Fast</button>
      </div>
      <button disabled>Continue<span aria-hidden="true">Animation</span></button>
    </figure>
    <figure class="clean">
      <figcaption>1 Revised</figcaption>
      <label for="zip">Postal code</label>
      <input id="zip" placeholder="00000" required aria-describedby="hint">
      <p id="hint">Use five digits.</p>
      <label>Order <input value="private-order" placeholder="secret-example"></label>
      <div role="radiogroup" aria-label="Delivery">
        <button role="radio" aria-checked="true">Standard</button>
        <button role="radio" aria-checked="false" tabindex="-1">Fast</button>
      </div>
      <fieldset role="radiogroup">
        <legend>Packaging</legend>
        <label><input type="radio" name="wrap" checked>Box</label>
        <label><input type="radio" name="wrap">Bag</label>
      </fieldset>
    </figure>`
  const server = Bun.serve({ port: 0, fetch: () => new Response(html, { headers: { 'content-type': 'text/html' } }) })

  try {
    const { results, review } = await auditUrl(`http://127.0.0.1:${server.port}/`, { out, variants: true, views: 'light-390', settle: 0 })
    const [current, revised] = results
    const issues = current.audit.findings.filter((item) => item.check === 'Forms')
    const guide = await Bun.file(review).text()

    expect(issues.map((item) => item.title)).toEqual([
      'Fields without a linked label',
      'Low placeholder contrast',
      'Missing label or description target',
      'Multiple selections in a single-choice group',
      'Multiple Tab stops in a choice group',
    ])
    expect(issues[1].measure).toContain('2.32:1')
    expect(current.audit.checks.find((item) => item.name === 'Forms').findings).toEqual(issues.map((issue) => current.audit.findings.indexOf(issue) + 1))
    expect(revised.audit.checks.find((item) => item.name === 'Forms').verdict).toBe('pass')
    expect(revised.views[0].placeholders.map((item) => item.label)).toEqual(['Postal code'])
    expect(JSON.stringify(results)).not.toContain('private-order')
    expect(guide).toContain('disabled buttons · Continue')
    expect(guide).not.toContain('ContinueAnimation')
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 30000)

test('reports individual retry results with unchanged alerts and keeps status counts separate', async () => {
  const out = (await $`mktemp -d`.text()).trim()
  const html = `<!doctype html><div role="alert">Unavailable</div>
    <button onclick="fetch('/unavailable')">Retry</button>
    <button onclick="document.querySelector('[role=alert]').remove()">Dismiss</button>`
  const server = Bun.serve({
    port: 0,
    fetch: (request) => new URL(request.url).pathname === '/unavailable'
      ? new Response('', { status: 503 })
      : new Response(html, { headers: { 'content-type': 'text/html' } }),
  })

  try {
    const { results, summary } = await auditUrl(`http://127.0.0.1:${server.port}/`, { out, views: 'light-390', settle: 0, probe: ['text=Retry', 'text=Dismiss'] })
    const [retry, dismiss] = results[0].views[0].probes

    expect(retry.failures).toEqual({ 'HTTP 503': 1 })
    expect(retry.unchangedAlerts).toEqual(['Unavailable'])
    expect(summary).toContain('Alerts unchanged · Unavailable')
    expect(dismiss.failures).toEqual({})
    expect(dismiss.alerts.after).toEqual([])
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 30000)

test('marks partially visible actions only on the unexpanded viewport and records initial scroll and focus', async () => {
  const out = (await $`mktemp -d`.text()).trim()
  const html = `<!doctype html><body style="margin:0">
    <main style="height:160px;overflow:auto;border:2px solid black">
      <div style="height:90px"><button>Earlier</button></div>
      <div style="height:145px"><input aria-label="Project" maxlength="60" value="private-value"></div>
      <button style="display:block;height:32px;width:100px" disabled>Continue</button>
      <button style="display:block;height:50px">Later</button>
    </main>
    <script>
      document.querySelector('input').focus()
      document.querySelector('main').scrollTop = 90
    </script>`
  const server = Bun.serve({ port: 0, fetch: () => new Response(html, { headers: { 'content-type': 'text/html' } }) })

  try {
    const { results, summary, review } = await auditUrl(`http://127.0.0.1:${server.port}/`, { out, views: 'light-320', settle: 0 })
    const { audit, views: [capture] } = results[0]
    const id = audit.findings.findIndex((item) => item.title.includes('partly visible')) + 1
    const [full, entry] = audit.screens

    expect(id).toBeGreaterThan(0)
    expect(capture.initial.visibleControls).toEqual(['Project', 'Continue'])
    expect(capture.initial.partialActions).toHaveLength(1)
    expect(capture.initial.partialActions[0]).toMatchObject({ label: 'Continue', visible: 15, height: 32 })
    expect(summary).toContain('maxlength 60')
    expect(summary).toContain('Focus on entry · Project · scroll offset 90px')
    expect(summary + JSON.stringify(capture.initial)).not.toContain('private-value')
    expect(full.markers.some((marker) => marker.finding === id)).toBe(false)
    expect(entry.image).toBe(capture.viewportImage)
    expect(entry.markers).toEqual([{ finding: id, x: 52 / 320 * 100, y: 154.5 / 640 * 100 }])
    expect(audit.notChecked).toContain('No desktop capture')
    expect(await Bun.file(review).text()).toContain('Only one theme captured')
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 30000)

test('detects text entering adjacent grid cells and reversed description groups without flagging ellipses or valid lists', async () => {
  const out = (await $`mktemp -d`.text()).trim()
  const html = `<!doctype html><style>
    .grid { display:grid;grid-template-columns:200px 200px;font:16px monospace }
    .grid div { min-width:0;white-space:nowrap }
    .cut { overflow:hidden;text-overflow:ellipsis }
    @media(max-width:1024px) { .grid { grid-template-columns:30px 200px } }
    </style>
    <div class="grid"><div><span>Capacity</span></div><div>8</div>
      <div class="cut">Truncated</div><div>9</div></div>
    <h2>Size</h2>
    <dl><div><div><dd>5</dd><dt>Width</dt></div></div><div><dd>4</dd><dt>Height</dt></div></dl>
    <dl><dt>First</dt><dt>Also first</dt><dd>One</dd><dd>1</dd></dl>
    <dl><div><dt>Outer</dt><dd><dl><dt>Child</dt><dd>Two</dd></dl></dd></div></dl>`
  const server = Bun.serve({ port: 0, fetch: () => new Response(html, { headers: { 'content-type': 'text/html' } }) })

  try {
    const { results } = await auditUrl(`http://127.0.0.1:${server.port}/`, { out, views: 'dark-1440,dark-1024', settle: 0 })
    const { audit, views: [wide, narrow] } = results[0]
    const titles = audit.findings.map((item) => item.title)
    const marked = (index) => audit.screens[index].markers.map((marker) => titles[marker.finding - 1])

    expect(wide.outline).toEqual({ levels: [2], main: false })
    expect(titles).toContain('No level-one heading')
    expect(wide.cellOverflows).toEqual([])
    expect(narrow.cellOverflows.map((item) => item.label)).toEqual(['Capacity'])
    expect(narrow.cellOverflows[0].overlap).toBeGreaterThan(30)
    expect(narrow.truncated.map((item) => item.label)).toEqual(['Truncated'])
    expect(narrow.reversedDescriptions.map((item) => item.label)).toEqual(['Width', 'Height'])
    expect(marked(0)).not.toContain('Text crosses a grid column at 1024px')
    expect(marked(1)).toContain('Text crosses a grid column at 1024px')
    expect(marked(0)).toContain('Description lists start with a value')
    expect(marked(1)).toContain('Description lists start with a value')
    expect(audit.notChecked).toContain('No phone capture')
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 30000)

test('attributes the minimum ratio only to matching labels and distinguishes capture changes from defects', () => {
  const capture = view({
    texts: [text({ text: 'Hint' }), text({ text: 'Count', color: [170, 170, 170, 1] })],
    initial: { navigation: [{ height: 900 }] },
    navigation: [{ height: 482 }],
    outline: { levels: [1, 2], main: true },
  })
  const { findings } = buildAudit([capture], {})
  const contrast = findings.find((item) => item.check === 'Contrast')

  expect(contrast.measure).toContain('2.32:1 on "Count"')
  expect(contrast.measure).not.toContain('Hint')
  expect(evidenceLines(capture).join(' ')).toContain('900px to 482px during scroll expansion')
  expect(findings.some((item) => item.check === 'Accessibility')).toBe(false)
})

test('retains completed live views and names every missing view when a later capture fails', async () => {
  const out = (await $`mktemp -d`.text()).trim()
  let visits = 0
  const server = Bun.serve({
    port: 0,
    fetch: (request) => {
      if (new URL(request.url).pathname !== '/') return new Response('')

      visits += 1

      return new Response('<button>Open</button>', { status: visits === 1 ? 200 : 503, headers: { 'content-type': 'text/html' } })
    },
  })

  try {
    await expect(auditUrl(`http://127.0.0.1:${server.port}/`, { out, views: 'dark-390,light-390,dark-1024', settle: 0 })).rejects.toThrow('HTTP 503')

    const draft = await Bun.file(`${out}/audit.json`).json()
    const missing = 'Incomplete capture. Missing light-390, dark-1024.'

    expect(draft.method).toContain('measurements at dark-390.')
    expect(draft.notChecked).toContain(missing)
    expect(draft.findings.some((item) => item.title.includes('Touch targets'))).toBe(true)
    expect(await Bun.file(draft.screens[0].image).exists()).toBe(true)
    expect(await Bun.file(`${out}/review.md`).text()).toContain(missing)
    expect(await Bun.file(`${out}/summary.txt`).text()).toContain(missing)
    expect(await Bun.file(`${out}/measurements.json`).json()).toHaveLength(1)
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 30000)
