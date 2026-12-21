import { join } from 'node:path'
import { chromium } from 'playwright-core'
import sharp from 'sharp'

import { readRounds } from './rounds.js'

const size = { width: 1456, height: 800 }
const coverPixels = 920

const capture = async (browser, mockupDir, theme) => {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: coverPixels / size.width })
  const page = await context.newPage()

  await page.addInitScript((value) => localStorage.setItem('theme', value), theme)
  await page.goto(`file://${mockupDir}/mockup.html`, { waitUntil: 'load' })
  await page.addStyleTag({ content: 'body { background: var(--surface-gray-1) !important; } *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }' })
  await page.evaluate(() => document.fonts.ready)

  const png = await page.screenshot()

  await sharp(png).webp({ quality: 65, effort: 6, smartSubsample: true }).toFile(`${mockupDir}/thumbnail-${theme}.webp`)
  await context.close()
}

export const writeThumbnails = async (mockupDirs) => {
  const browser = await chromium.launch()

  try {
    for (const mockupDir of mockupDirs) {
      await capture(browser, mockupDir, 'dark')
      await capture(browser, mockupDir, 'light')
    }
  } finally {
    await browser.close()
  }
}

if (import.meta.main) {
  const root = join(import.meta.dir, '..')
  const rounds = (await readRounds(root)).filter((round) => round.built && round.slug !== 'design-workspace-v1')

  await writeThumbnails(rounds.map((round) => `${root}/mockups/${round.slug}`))
  console.log(`Thumbnails written for ${rounds.length} rounds`)
}
