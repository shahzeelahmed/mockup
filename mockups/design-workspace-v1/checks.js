export const checkIcons = {
  spacing: 'lucide-ruler-dimension-line',
  typography: 'lucide-type',
  contrast: 'lucide-contrast',
  alignment: 'lucide-align-start-vertical',
  fit: 'lucide-smartphone',
  repetition: 'lucide-copy',
  accessibility: 'lucide-accessibility',
  forms: 'lucide-text-cursor-input',
}

export const verdicts = {
  pass: { label: 'Pass', dot: 'bg-surface-green-7' },
  mixed: { label: 'Mixed', dot: 'bg-surface-amber-7' },
  fail: { label: 'Fail', dot: 'bg-surface-red-7' },
}

export const iconOf = (check) => checkIcons[check.name.toLowerCase()] || 'lucide-list-checks'

export const issuesOf = (check) => (check.issues || []).map(({ title, measure }) => {
  const items = [...measure.matchAll(/"([^"]*)"(?:\s+(\d+) times)?/g)]

  if (items.length < 2) return { title, measure, items: [] }

  const lead = measure.slice(0, items[0].index).replace(/[:\s]+$/, '')
  const values = items.map(([, text, count]) => ({ text, count, label: count ? text + ' ×' + count : text }))

  return { title, measure: lead, items: values, isShort: values.every((item) => item.label.length <= 24) }
})
