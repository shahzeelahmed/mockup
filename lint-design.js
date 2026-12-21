import { Glob } from 'bun'

import inkContrast from './audit/ink-contrast.json'

const sizes = '(?:2xs|xs|sm|base|md|lg|xl|2xl|3xl|4xl)'

const lowInk = Object.entries(inkContrast)
  .map(([token, themes]) => [token, Math.min(...Object.values(themes).map((surfaces) => surfaces['surface-base'] ?? 21))])
  .filter(([, ratio]) => ratio < 4.5)

const isIconLike = (line) => /lucide-|\bsize-\d|<svg|aria-hidden|placeholder/.test(line)

const vueRules = [
  { priority: 2, name: 'low-contrast-ink', test: (line) => lowInk.find(([token]) => new RegExp(`(?:^|[\\s"'])${token}(?=[\\s"'])`).test(line) && !isIconLike(line)), message: ([token, ratio]) => `${token} is ${ratio}:1 on surface-base; readable text needs 4.5:1. Use text-ink-gray-6 for labels, gray-7 or darker for values.` },
  { priority: 2, name: 'size-plus-weight', test: (line) => new RegExp(`\\btext-(?:p-)?${sizes}\\b[^"']*\\bfont-(?:medium|semibold|bold|normal)\\b|\\bfont-(?:medium|semibold|bold|normal)\\b[^"']*\\btext-(?:p-)?${sizes}\\b`).test(line), message: () => 'Size plus font-* drops the tracking. Use the named class, such as text-base-medium.' },
  { priority: 2, name: 'raw-button', test: (line) => /<button[\s>]/.test(line), message: () => 'Hand-rolled <button>. Use the frappe-ui Button.' },
  { priority: 2, name: 'dashed-border', test: (line) => /\bborder-(?:dashed|dotted)\b/.test(line), message: () => 'No dashed or dotted borders.' },
  { priority: 2, name: 'gradient', test: (line) => /\bbg-gradient-|linear-gradient|radial-gradient/.test(line), message: () => 'No gradients.' },
  { priority: 2, name: 'raw-colour', test: (line) => /\b(?:bg|text|border)-(?:gray|slate|zinc|neutral|red|green|blue|amber|yellow|orange|violet)-\d{2,3}\b|\b(?:bg|text|border)-(?:white|black)\b|#[0-9a-f]{3,8}\b/i.test(line), message: () => 'Raw colour. Use surface-*, ink-* and outline-* tokens.' },
  { priority: 2, name: 'sidebar-surface', test: (line) => /\bbg-surface-sidebar\b/.test(line), message: () => 'bg-surface-sidebar is transparent in dark. Use bg-surface-alpha-sidebar.' },
  { priority: 3, name: 'hover-gray-1', test: (line) => /\bhover:bg-surface-gray-1\b/.test(line), message: () => 'Hover fills are surface-gray-2; gray-1 vanishes on elevated dark surfaces.' },
  { priority: 3, name: 'uppercase', test: (line) => /\b(?:uppercase|tracking-wider|tracking-widest)\b/.test(line), message: () => 'Sentence case, no tracked-out caps.' },
  { priority: 3, name: 'arbitrary-value', test: (line) => /\b[\w:-]+-\[(?!940px\]|770px\]|20rem\])[^\]]+\]/.test(line), message: () => 'Arbitrary Tailwind value. Use a token from the scale.' },
]

const cssRules = [
  { priority: 2, name: 'low-contrast-ink', test: (line) => /(?:^|[\s;{])color\s*:/.test(line) && lowInk.find(([token]) => line.includes(`var(--${token.replace('text-', '')})`)), message: ([token, ratio]) => `${token.replace('text-', '--')} is ${ratio}:1 on surface-base; readable text needs 4.5:1. Use --ink-gray-6 for labels, gray-7 or darker for values.` },
  { priority: 2, name: 'raw-colour', test: (line) => /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(line) && !/var\(--|mask/.test(line), message: () => 'Raw colour in CSS. Use a var(--surface-*), var(--ink-*) or var(--outline-*) token.' },
  { priority: 2, name: 'dashed-border', test: (line) => /\b(?:dashed|dotted)\b/.test(line), message: () => 'No dashed or dotted borders.' },
  { priority: 2, name: 'gradient', test: (line) => /linear-gradient|radial-gradient/.test(line) && !/mask/.test(line), message: () => 'No gradients.' },
  { priority: 2, name: 'undefined-token', test: (line) => /--surface-(?:white|modal)\b/.test(line), message: () => '--surface-white and --surface-modal are not defined. Use --surface-base.' },
]

export const lintSource = (source, kind) => {
  const rules = kind === 'css' ? cssRules : vueRules
  const lines = source.split('\n')
  const solid = lines.filter((line) => /variant="solid"/.test(line)).length
  const issues = lines.flatMap((line, index) =>
    rules.flatMap((rule) => {
      const hit = rule.test(line)

      return hit ? [{ line: index + 1, priority: rule.priority, rule: rule.name, message: rule.message(hit), snippet: line.trim().slice(0, 100) }] : []
    }),
  )

  return solid > 1 ? [...issues, { line: 0, priority: 2, rule: 'many-solid-buttons', message: `${solid} solid buttons in one file; keep one primary per screen.`, snippet: '' }] : issues
}

export const lintFiles = async (paths) => {
  const results = []

  for (const path of paths) {
    const kind = path.endsWith('.css') ? 'css' : 'vue'

    for (const issue of lintSource(await Bun.file(path).text(), kind)) results.push({ path, ...issue })
  }

  return results
}

export const roundFiles = async (directory) => [...new Glob('**/*.{vue,css}').scanSync({ cwd: directory, absolute: true })].filter((path) => !path.includes('node_modules'))

if (import.meta.main) {
  const targets = Bun.argv.slice(2)

  if (!targets.length) throw new Error('Usage: bun lint-design.js <file.vue | file.css | round-directory>...')

  const paths = (await Promise.all(targets.map(async (target) => ((await Bun.file(target).exists()) ? [target] : roundFiles(target))))).flat()
  const issues = await lintFiles(paths)

  for (const issue of issues) console.log(`P${issue.priority} ${issue.path}:${issue.line} ${issue.rule}: ${issue.message}${issue.snippet ? `\n    ${issue.snippet}` : ''}`)

  console.log(issues.length ? `${issues.length} issues in ${paths.length} files` : `Clean: ${paths.length} files`)
  process.exitCode = issues.some((issue) => issue.priority <= 2) ? 1 : 0
}
