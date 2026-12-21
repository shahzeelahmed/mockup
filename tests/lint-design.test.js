import { expect, test } from 'bun:test'

import { lintSource } from '../lint-design.js'
import { blockingFindings } from '../workspace/round-check.js'

test('flags low-contrast ink, size plus weight and raw buttons, and passes clean markup', () => {
  const rules = lintSource('<span class="text-sm text-ink-gray-5">Meta</span>\n<p class="text-base font-medium">x</p>\n<button>Go</button>\n<span class="lucide-x size-4 text-ink-gray-4" />', 'vue').map((issue) => issue.rule)

  expect(rules).toEqual(['low-contrast-ink', 'size-plus-weight', 'raw-button'])
  expect(lintSource('<span class="text-sm text-ink-gray-6">Meta</span>', 'vue')).toEqual([])
})

test('blocks open P1 and P2 findings, skipping references and accepted findings', () => {
  const audit = (titles) => ({ findings: titles.map(([priority, title]) => ({ priority, title })) })
  const results = [
    { label: 'Current', isReference: true, audit: audit([[1, 'Sideways scroll at 390px']]) },
    { label: '1 A · Pills', isReference: false, audit: audit([[2, '16 text nodes under 4.5:1 in dark'], [2, '5 boxes of equal weight'], [3, 'Sizes off the type scale']]) },
  ]
  const blocking = blockingFindings(results, { accepted: ['7 boxes of equal weight'] })

  expect(blocking.map((finding) => finding.title)).toEqual(['16 text nodes under 4.5:1 in dark'])

  const designs = [...results, { label: '10 B · Ledger', isReference: false, audit: audit([[1, 'Clipped cost']]) }]

  expect(blockingFindings(designs, { selectedVariant: 'V01' })).toHaveLength(2)
  expect(blockingFindings(designs, { selectedVariant: 'B · Ledger' })[0].title).toBe('Clipped cost')
  expect(() => blockingFindings(designs, { selectedVariant: 'V02' })).toThrow('found 0')
  expect(() => blockingFindings(designs, { selectedVariant: 'Current' })).toThrow('No designs checked')
})
