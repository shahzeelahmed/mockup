import { previewFor, profileFor, profileForTarget } from './audit-scenarios.js'
import { finishReview, validateCoverage } from './audit-decisions.js'
import { listDirectories, validSlug, writeJson } from './workspace.js'

const imageExtensions = new Set(['png', 'jpg', 'jpeg', 'webp'])
const verdicts = new Set(['pass', 'mixed', 'fail'])

const text = (value, field) => {
  if (value == null) return ''
  if (typeof value !== 'string') throw new Error(`${field} must be text`)

  return value.trim()
}

const list = (value, field) => {
  if (value == null) return []
  if (!Array.isArray(value)) throw new Error(`${field} must be a list`)

  return value
}

const normalizeFinding = (finding, index, profile) => {
  const priority = Number(finding.priority)
  const preview = previewFor(finding.preview, profile)
  const steps = text(finding.proof?.steps, 'proof steps')
  const saw = text(finding.proof?.saw, 'proof result')
  const tags = [...new Set(list(finding.tags, 'tags').map((tag) => text(tag, 'tag')).filter(Boolean))]

  if (finding.preview != null && !profile) throw new Error('Unsupported preview for this target')
  if (finding.preview != null && !preview) throw new Error(`Finding ${index + 1} needs a valid preview state, anchor, theme and width`)

  if (![1, 2, 3].includes(priority)) throw new Error(`Finding ${index + 1} needs a priority of 1, 2 or 3`)
  if (!text(finding.title, 'title')) throw new Error(`Finding ${index + 1} needs a title`)

  return {
    priority,
    title: text(finding.title, 'title'),
    check: text(finding.check, 'check'),
    measure: text(finding.measure, 'measure'),
    fix: text(finding.fix, 'fix'),
    ...(preview && { preview }),
    ...(finding.rule && { rule: text(finding.rule, 'rule') }),
    ...(steps && saw && { proof: { steps, saw } }),
    ...(tags.length && { tags }),
  }
}

const normalizeCheck = (check, findingCount) => {
  const verdict = text(check.verdict, 'verdict').toLowerCase()
  const findings = list(check.findings, 'findings')

  if (!verdicts.has(verdict)) throw new Error('A check verdict must be pass, mixed or fail')
  if (!findings.every((number) => Number.isInteger(number) && number >= 1 && number <= findingCount)) throw new Error('A check can only list findings that exist')

  return { name: text(check.name, 'name'), verdict, measure: text(check.measure, 'measure'), findings }
}

const normalizeMarker = (marker, findingCount) => {
  const finding = Number(marker.finding)
  const inRange = (value) => Number.isFinite(value) && value >= 0 && value <= 100

  if (!Number.isInteger(finding) || finding < 1 || finding > findingCount) throw new Error('A marker must point at a finding')
  if (!inRange(marker.x) || !inRange(marker.y)) throw new Error('Marker x and y are percentages from 0 to 100')

  return { finding, x: marker.x, y: marker.y }
}

export const normalizeAudit = (input) => {
  if (!text(input.title, 'title')) throw new Error('Give the audit a title')

  const profile = profileForTarget(input.target)
  const findings = list(input.findings, 'findings').map((finding, index) => normalizeFinding(finding, index, profile))
  const summary = list(input.summary, 'summary').map(cell => {
    const label = text(cell.label, 'label')
    const priority = label.match(/^P([123])\b/i)?.[1]
    const count = priority && findings.filter(item => item.priority === Number(priority)).length

    return { label, value: priority ? String(count) : text(String(cell.value), 'value') }
  })

  const simulator = input.simulator ?? (findings.some(item => item.preview) ? profile.id : undefined)

  if (simulator != null && (!profile || profileFor(simulator) !== profile)) throw new Error('Unsupported preview for this target')

  return {
    title: text(input.title, 'title'),
    ...(simulator && { simulator }),
    app: text(input.app, 'app'),
    target: text(input.target, 'target'),
    source: text(input.source, 'source'),
    date: text(input.date, 'date'),
    method: text(input.method, 'method'),
    notChecked: text(input.notChecked, 'notChecked'),
    summary,
    checks: list(input.checks, 'checks').map((check) => normalizeCheck(check, findings.length)),
    findings,
    screens: list(input.screens, 'screens').map((screen) => ({
      image: text(screen.image, 'image'),
      caption: text(screen.caption, 'caption'),
      markers: list(screen.markers, 'markers').map((marker) => normalizeMarker(marker, findings.length)),
    })),
  }
}

const copyScreens = async (destination, screens) => {
  const saved = []

  for (const [index, screen] of screens.entries()) {
    const extension = screen.image.split('.').pop().toLowerCase()

    if (!imageExtensions.has(extension)) throw new Error('Screens must be PNG, JPEG or WebP')
    if (!(await Bun.file(screen.image).exists())) throw new Error(`Screen not found: ${screen.image}`)

    const name = `screen-${index + 1}.${extension}`

    await Bun.write(`${destination}/${name}`, Bun.file(screen.image))
    saved.push({ ...screen, image: name })
  }

  return saved
}

export const saveAudit = async (root, slug, input) => {
  if (!validSlug(slug)) throw new Error('Use a kebab-case audit slug')

  const reviewed = input.review ? await finishReview(input) : input
  const audit = normalizeAudit(reviewed)

  if (reviewed.coverage) audit.coverage = validateCoverage(reviewed.coverage, audit)

  const destination = `${root}/audits/${slug}`

  audit.screens = await copyScreens(destination, audit.screens)
  audit.createdAt = new Date().toISOString()

  await writeJson(`${destination}/audit.json`, audit)

  return { ...audit, slug }
}

const readAudit = async (directory, slug) => {
  const data = await Bun.file(`${directory}/${slug}/audit.json`).json()
  const audit = normalizeAudit(data)

  const profile = profileForTarget(audit.target)

  if (profile) {
    const file = Bun.file(`${directory}/${slug}/replays.json`)
    const replays = await file.exists() ? await file.json() : {}

    for (const finding of audit.findings) {
      const preview = previewFor(replays[finding.title], profile)

      if (!finding.preview && preview) {
        audit.simulator = profile.id
        finding.preview = preview
        finding.guided = true
      }
    }
  }

  audit.screens = audit.screens.filter((screen) => /^screen-\d+\.(png|jpe?g|webp)$/.test(screen.image))

  return { ...audit, createdAt: String(data.createdAt || ''), slug }
}

export const readAudits = async (root) => {
  const directory = `${root}/audits`
  const slugs = await listDirectories(directory, 'audit.json')
  const audits = await Promise.all(slugs.map((slug) => readAudit(directory, slug)))

  return audits.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
