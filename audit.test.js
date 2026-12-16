import { expect, test } from 'bun:test'
import { $ } from 'bun'

import { auditUrl } from './audit.js'
import { buildAudit, contrastRatio } from './audit-rules.js'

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
  </body>`
  const server = Bun.serve({ port: 0, fetch: () => new Response(html, { headers: { 'content-type': 'text/html' } }) })

  try {
    const { results } = await auditUrl(`http://127.0.0.1:${server.port}/`, { out, views: 'light-1440,light-390', settle: '0' })
    const { audit } = results[0]
    const titles = audit.findings.map((finding) => finding.title)

    expect(titles).toContain('1 text nodes under 4.5:1 in light')
    expect(titles).toContain('Touch targets under 44px at 390px')
    expect(audit.screens[1].markers.length).toBe(1)
    expect((await Bun.file(`${out}/light-390.png`).arrayBuffer()).byteLength).toBeGreaterThan(0)
  } finally {
    server.stop()
    await $`rm -rf ${out}`
  }
}, 60000)
