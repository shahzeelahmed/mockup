import { expect, test } from 'bun:test'
import { $ } from 'bun'

import { readAudits, saveAudit } from '../audit/library.js'
import { writeGallery } from '../workspace/rounds.js'

const audit = (overrides = {}) => ({
  title: 'Billing overview',
  findings: [{ priority: 1, title: '</script><script>alert(1)</script>', check: 'Content' }],
  checks: [{ name: 'Contrast', verdict: 'Fail', measure: '4.18:1' }],
  ...overrides,
})

test('saves screens beside the audit and embeds it safely in the gallery', async () => {
  const root = (await $`mktemp -d`.text()).trim()

  try {
    const image = `${root}/shot.png`

    await Bun.write(image, new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
    await Bun.write(`${root}/gallery.html`, '<script>window.__DESIGN_AUDITS__ = /* AUDITS_DATA */ [];</script>')
    await saveAudit(root, 'billing', audit({ screens: [{ image, caption: 'Top', markers: [{ finding: 1, x: 10, y: 20 }] }] }))
    await writeGallery(root)

    const [saved] = await readAudits(root)
    const html = await Bun.file(`${root}/mockups/index.html`).text()

    expect(saved.screens[0].image).toBe('screen-1.png')
    expect(saved.checks[0].verdict).toBe('fail')
    expect(await Bun.file(image).exists()).toBe(true)
    expect(html).not.toContain('</script><script>alert(1)</script>')
  } finally {
    await $`rm -rf ${root}`
  }
})

test('rejects a bad slug, priority, verdict, marker or check link', async () => {
  const root = (await $`mktemp -d`.text()).trim()

  try {
    await expect(saveAudit(root, '../escape', audit())).rejects.toThrow()
    await expect(saveAudit(root, 'priority', audit({ findings: [{ priority: 4, title: 'x' }] }))).rejects.toThrow()
    await expect(saveAudit(root, 'verdict', audit({ checks: [{ name: 'x', verdict: 'ok' }] }))).rejects.toThrow()
    await expect(saveAudit(root, 'link', audit({ checks: [{ name: 'x', verdict: 'pass', findings: [2] }] }))).rejects.toThrow()
    await expect(saveAudit(root, 'marker', audit({ screens: [{ image: 'x.png', markers: [{ finding: 2, x: 0, y: 0 }] }] }))).rejects.toThrow()
  } finally {
    await $`rm -rf ${root}`
  }
})

test('round-trips live anchors and rejects unsupported previews', async () => {
  const root = (await $`mktemp -d`.text()).trim()
  const preview = { state: 'retry', anchor: 'alert', theme: 'dark', width: 390 }
  const data = (options, target = '/dashboard/servers/new') => audit({
    target,
    findings: [{ priority: 1, title: 'Retry', preview: { ...preview, ...options } }],
  })

  try {
    await saveAudit(root, 'new-server', data({ unexpected: 'discarded' }))

    const [saved] = await readAudits(root)

    expect(saved.findings[0].preview).toEqual(preview)

    for (const patch of [{ state: 'unknown' }, { width: 99 }, { width: 321.5 }, { width: 3000 }, { theme: 'invalid' }, { anchor: 'body' }]) {
      await expect(saveAudit(root, 'invalid', data(patch))).rejects.toThrow('preview')
    }

    await expect(saveAudit(root, 'invalid', data({}, '/dashboard/team'))).rejects.toThrow('target')
  } finally {
    await $`rm -rf ${root}`
  }
})
