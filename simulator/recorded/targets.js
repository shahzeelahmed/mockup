export const namedTargets = () => {
  const visible = (node) => node.getClientRects().length > 0 && node.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  const slug = (text) => (text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 4).join('-')
  const kinds = [
    ['alert', '[role="alert"], [data-layout="banner"]'],
    ['heading', 'h1, h2, h3'],
    ['field', 'input:not([type="hidden"]), textarea, select, [role="combobox"]'],
    ['choice', '[role="radiogroup"], [role="tablist"]'],
    ['table', 'table, [role="table"], [role="grid"]'],
    ['button', 'button, a[href]'],
    ['panel', '[role="dialog"], aside'],
  ]
  const targets = {}
  const seen = new Set()

  for (const [kind, selector] of kinds) {
    for (const node of document.querySelectorAll(selector)) {
      if (seen.has(node) || !visible(node)) continue

      const label = slug(node.getAttribute('aria-label') || node.getAttribute('placeholder') || node.innerText?.split('\n')[0] || node.getAttribute('name'))
      const base = label ? kind + '-' + label : kind
      let name = base
      let count = 2

      while (targets[name]) name = base + '-' + count++

      targets[name] = node
      seen.add(node)
    }
  }

  return targets
}
