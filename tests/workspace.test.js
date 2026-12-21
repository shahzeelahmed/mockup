import { expect, test } from 'bun:test'
import { $ } from 'bun'

import { initializeMetadata, readRounds, writeGallery } from '../workspace/rounds.js'

const temporaryRoot = async () => (await $`mktemp -d`.text()).trim()

const copyTools = async (root) => {
  for (const name of ['manage.js', 'workspace/rounds.js', 'gallery.html', 'workspace/inspos.js', 'audit/library.js', 'audit/scenarios.js', 'simulator/profile.json', 'simulator/billing/profile.json', 'simulator/recorded/index.js', 'audit/protocol.js', 'audit/simulation.js', 'simulator/cache.js', 'audit/comparison.js', 'audit/decisions.js', 'workspace/round-check.js', 'audit.js', 'audit/sweep.js', 'audit/sweep-page.js', 'audit/page.js', 'audit/evidence.js', 'audit/review.js', 'audit/rules.js', 'audit/report.js', 'lint-design.js', 'audit/ink-contrast.json']) {
    await Bun.write(`${root}/${name}`, Bun.file(`${import.meta.dir}/../${name}`))
  }
}

test('migration preserves notes and explicit metadata; gallery escapes embedded scripts', async () => {
  const root = await temporaryRoot()

  try {
    for (const slug of ['example', 'example-v2']) {
      await Bun.write(`${root}/mockups/${slug}/Mockup.vue`, '<template>Example</template>')
      await Bun.write(`${root}/mockups/${slug}/notes.md`, 'Historical approval notes')
    }

    await Bun.write(`${root}/gallery.html`, Bun.file(`${import.meta.dir}/../gallery.html`))
    await initializeMetadata(root)

    const file = `${root}/mockups/example-v2/design.json`
    const metadata = await Bun.file(file).json()

    expect(metadata.parent).toBe('example')
    expect(metadata.status).toBe('exploring')

    metadata.status = 'selected'
    metadata.objective = '</script><script>alert(1)</script>'

    await Bun.write(file, JSON.stringify(metadata))
    await initializeMetadata(root)
    await writeGallery(root)

    expect((await readRounds(root)).find((round) => round.slug === 'example-v2').status).toBe('selected')
    expect(await Bun.file(`${root}/mockups/example/notes.md`).text()).toBe('Historical approval notes')
    expect(await Bun.file(`${root}/mockups/index.html`).text()).not.toContain(metadata.objective)
  } finally {
    await $`rm -rf ${root}`
  }
})

test('fork keeps the parent and rejects overwrites and traversal', async () => {
  const root = await temporaryRoot()

  try {
    await copyTools(root)

    const files = {
      'Mockup.vue': '<template>Hello</template>',
      'notes.md': 'Original notes',
      'mockup.html': 'Original export',
      'thumbnail.png': 'image',
    }

    for (const [name, body] of Object.entries(files)) await Bun.write(`${root}/mockups/example/${name}`, body)

    const run = (...args) => Bun.spawnSync([process.execPath, `${root}/manage.js`, ...args]).exitCode

    expect(run('status', 'example', 'superseded')).toBe(0)
    expect(run('fork', 'example', 'example-v2')).toBe(0)
    expect((await Bun.file(`${root}/mockups/example/design.json`).json()).status).toBe('superseded')
    expect((await Bun.file(`${root}/mockups/example-v2/design.json`).json()).parent).toBe('example')
    expect(await Bun.file(`${root}/mockups/example-v2/mockup.html`).exists()).toBe(false)
    expect(await Bun.file(`${root}/mockups/example-v2/thumbnail.png`).exists()).toBe(false)
    expect(run('fork', 'example', 'example-v2')).not.toBe(0)
    expect(run('fork', 'example', '../escape')).not.toBe(0)
    expect(run('status', 'example', 'wrong')).not.toBe(0)
  } finally {
    await $`rm -rf ${root}`
  }
}, 30000)

test('requires reviewed live drafts at the gallery command and permits standalone static imports', async () => {
  const root = await temporaryRoot()

  try {
    await copyTools(root)

    const run = (...args) => Bun.spawnSync([process.execPath, `${root}/manage.js`, ...args], { cwd: root })
    const draft = {
      title: 'Example',
      target: '/example',
      checks: [{ name: 'Fit', verdict: 'mixed', measure: 'Clipping', findings: [1] }],
      findings: [{ title: 'Clipped label', priority: 2, check: 'Fit', measure: 'Only 20px', fix: 'Wrap labels.' }],
      screens: [],
    }

    await Bun.write(`${root}/audit.json`, JSON.stringify(draft))

    expect(run('audit', 'example', 'audit.json').exitCode).toBe(1)
    expect(run('review', 'reviewed.json', 'audit.json').exitCode).toBe(0)
    expect(run('audit', 'example', 'reviewed.json').exitCode).toBe(1)
    expect(await Bun.file(`${root}/audits/example/audit.json`).exists()).toBe(false)

    const reviewed = await Bun.file(`${root}/reviewed.json`).json()

    reviewed.findings[0].decision = 'keep'

    await Bun.write(`${root}/reviewed.json`, JSON.stringify(reviewed))

    expect(run('audit', 'example', 'reviewed.json').exitCode).toBe(0)
    expect(run('audit', 'static', 'audit.json', '--static').exitCode).toBe(0)

    const saved = await Bun.file(`${root}/audits/example/audit.json`).json()

    expect(saved.coverage.decisions[0]).toMatchObject({ from: ['1#1'], finding: 1, decision: 'keep' })
    expect(saved.review).toBeUndefined()
  } finally {
    await $`rm -rf ${root}`
  }
})
