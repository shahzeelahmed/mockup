import { expect, test } from 'bun:test'
import { $ } from 'bun'

import { combineDrafts, finishReview, startReview } from '../audit/decisions.js'
import { saveAudit } from '../audit/library.js'

const draft = (width, titles) => ({
  title: 'Settings',
  target: '/settings',
  checks: [{ name: 'Fit', verdict: 'mixed', measure: 'Check fit', findings: titles.map((_, index) => index + 1) }],
  findings: titles.map((title) => ({ title, priority: 2, check: 'Fit', measure: title + ' [dark-' + width + ']', fix: 'Allow wrapping.' })),
  screens: [{ image: 'test.png', caption: 'Dark, ' + width + 'px', markers: titles.map((_, index) => ({ x: 10 * index, y: 54, finding: index + 1 })) }],
})

const withReview = async (run) => {
  const root = (await $`mktemp -d`.text()).trim()
  const files = [root + '/desktop.json', root + '/phone.json']

  try {
    await Bun.write(files[0], JSON.stringify(draft(1440, ['First', 'Second'])))
    await Bun.write(files[1], JSON.stringify(draft(390, ['Second', 'Third'])))

    const report = await startReview(root + '/reviewed.json', files)

    await run({ root, files, report })
  } finally {
    await $`rm -rf ${root}`
  }
}

test('combines repeated evidence across widths without losing occurrences or merging different measurements', () => {
  const phone = draft(390, ['First', 'Second'])

  phone.findings[1].measure = 'Different evidence [dark-390]'

  const review = combineDrafts([draft(1440, ['First', 'Second']), phone])

  expect(review.findings.length).toBe(3)
  expect(review.findings[0]).toMatchObject({ id: 'D1', measure: 'First [dark-1440, dark-390]', from: ['1#1', '2#1'], decision: 'pending' })
  expect(review.checks[0].findings).toEqual(['D1', 'D2', 'D3'])
  expect(review.screens[1].markers.map((marker) => marker.finding)).toEqual(['D1', 'D3'])
  expect(() => combineDrafts([phone, { ...phone, target: '/other' }])).toThrow('same target')
})

test('a simulator finding keeps its own width and theme even when the live draft used a different viewport', () => {
  const phone = draft(390, ['Action below fold'])
  const measure = 'Simulated · normal-light-1024. Action at y=1230.'

  Object.assign(phone.findings[0], { measure, preview: { state: 'normal', anchor: 'create', width: 1024, theme: 'light' } })

  expect(combineDrafts([phone]).findings[0].measure).toBe(measure)
})

test('blocks pending, removed and duplicated rows, changed drafts and missing evidence before saving', () => withReview(async ({ root, files, report }) => {
  await expect(startReview(root + '/reviewed.json', files)).rejects.toThrow('EEXIST')
  await expect(saveAudit(root, 'settings', report)).rejects.toThrow('D1 First')

  const [first, second, third] = report.findings

  first.decision = 'keep'
  second.decision = 'merge'
  third.decision = 'dismiss'

  await expect(finishReview({ ...report, findings: [first, second] })).rejects.toThrow('D3 Third')
  await expect(finishReview({ ...report, findings: [first, second, third, third] })).rejects.toThrow('unique')
  await expect(finishReview(report)).rejects.toThrow('reason')

  second.reason = 'Both labels cross the same divider.'
  second.into = 'D3'

  await expect(finishReview(report)).rejects.toThrow('retained finding')

  second.into = 'D1'

  await expect(finishReview(report)).rejects.toThrow('D3 needs a reason')

  third.reason = 'The full label appears on entry.'

  await expect(finishReview({ ...report, checks: [] })).rejects.toThrow('check link')
  await expect(finishReview({ ...report, checks: [{ findings: ['other'] }] })).rejects.toThrow('Unknown finding')
  await Bun.write(files[1], JSON.stringify(draft(390, ['Replaced'])))
  await expect(saveAudit(root, 'settings', report)).rejects.toThrow('draft set changed')

  expect(await Bun.file(root + '/audits/settings/audit.json').exists()).toBe(false)
}))

test('remaps check and screen links after sorting, merging, adding and dismissing findings and keeps a portable record', () => withReview(async ({ root, report }) => {
  const [first, second, third] = report.findings

  first.decision = 'keep'
  second.decision = 'merge'
  second.into = 'D1'
  second.reason = 'Both labels cross the same divider.'
  third.decision = 'dismiss'
  third.reason = 'Only the expanded capture changes the height.'
  report.findings.unshift({ id: 'manual', title: 'Focus lost', check: 'Fit', measure: 'Retry drops focus.', fix: 'Restore focus.', priority: 1, proof: { steps: 'Press Retry.', saw: 'Focus moved to the page.' } })
  report.checks[0].findings.push('manual')

  await Bun.write(root + '/image.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47]))

  for (const screen of report.screens) screen.image = root + '/image.png'

  const saved = await saveAudit(root, 'settings', report)

  expect(saved.findings.map((item) => item.title)).toEqual(['Focus lost', 'First'])
  expect(saved.checks[0].findings).toEqual([1, 2])
  expect(saved.screens[1].markers).toEqual([{ finding: 2, x: 0, y: 54 }])
  expect(saved.coverage.decisions.map((item) => item.finding)).toEqual([2, 2, null])
  expect(JSON.stringify(saved)).not.toContain(root)

  for (const screen of saved.screens) screen.image = root + '/audits/settings/' + screen.image

  const transferred = await saveAudit(root, 'transfer', saved)

  expect(transferred.coverage).toEqual(saved.coverage)

  saved.coverage.decisions.pop()

  await expect(saveAudit(root, 'broken', saved)).rejects.toThrow('Unreviewed')
}))
