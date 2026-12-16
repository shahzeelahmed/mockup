import { chromium } from 'playwright-core'

import { contrastRatio } from './audit-rules.js'

const surfaces = ['--surface-base', '--surface-gray-1', '--surface-gray-2']

const readTokens = () => {
  const names = new Set()

  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) for (const name of rule.style ?? []) if (/^--(ink|surface)-/.test(name)) names.add(name)
    } catch {}
  }

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  const style = getComputedStyle(document.documentElement)

  const rgb = (value) => {
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = '#000'
    context.fillStyle = value
    context.fillRect(0, 0, 1, 1)

    return [...context.getImageData(0, 0, 1, 1).data].map((channel, index) => (index === 3 ? channel / 255 : channel))
  }

  return Object.fromEntries([...names].map((name) => [name, rgb(style.getPropertyValue(name).trim())]))
}

export const buildInkTable = async (url) => {
  const browser = await chromium.launch()
  const table = {}

  try {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ colorScheme: theme })

      await page.goto(url, { waitUntil: 'domcontentloaded' })
      await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme)

      const tokens = await page.evaluate(readTokens)

      for (const [name, color] of Object.entries(tokens)) {
        if (!name.startsWith('--ink-')) continue

        const ratios = Object.fromEntries(surfaces.filter((surface) => tokens[surface]).map((surface) => [surface.replace('--', ''), contrastRatio(color, tokens[surface])]))

        table[name.replace('--', 'text-')] = { ...table[name.replace('--', 'text-')], [theme]: ratios }
      }

      await page.close()
    }
  } finally {
    await browser.close()
  }

  return table
}

if (import.meta.main) {
  const url = Bun.argv[2] ?? 'http://127.0.0.1:4818/'
  const table = await buildInkTable(url)

  await Bun.write(`${import.meta.dir}/ink-contrast.json`, `${JSON.stringify(table, null, 2)}\n`)
  console.log(`${Object.keys(table).length} ink tokens written to ink-contrast.json`)
}
