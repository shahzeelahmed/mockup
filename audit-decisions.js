import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { protocolFor, resolveTasks, validateProtocol } from './audit-protocol.js'

const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const sourceKey = (item) => JSON.stringify([item.check, item.priority, item.title, item.measure, item.fix])
const ranks = ['pass', 'mixed', 'fail']

export const combineDrafts = (drafts) => {
  const first = drafts[0]
  const candidates = new Map()
  const checks = new Map()
  const screens = []

  if (!first || !first.target) throw new Error('Provide at least one browser draft with a target.')

  for (const [index, draft] of drafts.entries()) {
    if (draft.target !== first.target) throw new Error('Use drafts for the same target.')
    if (draft.review || draft.coverage) throw new Error('Use the original automated drafts.')

    const views = draft.screens.map((screen) => screen.caption.match(/^(Dark|Light), (\d+)px$/)).filter(Boolean)
      .map((match) => match[1].toLowerCase() + '-' + match[2])

    const ids = draft.findings.map((item, number) => {
      const isPlaced = Boolean(item.simulated || item.preview)
      const match = !isPlaced && item.measure.match(/ \[((?:dark|light)-\d+(?:, (?:dark|light)-\d+)*)\]$/)
      const measure = match ? item.measure.slice(0, match.index) : item.measure
      const key = sourceKey({ ...item, measure })

      if (!candidates.has(key)) {
        candidates.set(key, { ...item, measure, id: 'D' + (candidates.size + 1), from: [], views: new Set() })
      }

      const candidate = candidates.get(key)

      candidate.from.push(`${index + 1}#${number + 1}`)

      const liveViews = isPlaced ? [] : match ? match[1].split(', ') : views

      for (const view of liveViews) {
        candidate.views.add(view)
      }

      return candidate.id
    })
    const idFor = (number) => {
      if (!Number.isInteger(number) || !ids[number - 1]) throw new Error(`Unknown finding ${number} in draft ${index + 1}.`)

      return ids[number - 1]
    }

    for (const check of draft.checks) {
      if (!checks.has(check.name)) checks.set(check.name, { name: check.name, verdict: 'pass', measures: new Set(), findings: new Set() })

      const merged = checks.get(check.name)

      if (ranks.indexOf(check.verdict) > ranks.indexOf(merged.verdict)) merged.verdict = check.verdict

      merged.measures.add(check.measure)

      for (const number of check.findings) merged.findings.add(idFor(number))
    }

    for (const screen of draft.screens) {
      screens.push({ ...screen, markers: screen.markers.map((marker) => ({ ...marker, finding: idFor(marker.finding) })) })
    }
  }

  const findings = [...candidates.values()].map(({ views, ...item }) => ({
    ...item,
    measure: item.measure + (views.size ? ' [' + [...views].join(', ') + ']' : ''),
    decision: 'pending',
  }))

  return {
    ...first,
    method: [...new Set(drafts.map((draft) => draft.method))].join(' '),
    notChecked: [...new Set(drafts.map((draft) => draft.notChecked))].join(' '),
    summary: drafts.length === 1 ? first.summary : [],
    checks: [...checks.values()].map(({ name, verdict, measures, findings }) => ({ name, verdict, measure: [...measures].join(' '), findings: [...findings] })),
    findings,
    screens,
  }
}

const loadDrafts = async (paths) => {
  if (!Array.isArray(paths) || !paths.length || new Set(paths).size !== paths.length) throw new Error('Provide distinct draft paths.')

  return Promise.all(paths.map((path) => Bun.file(path).json()))
}

export const startReview = async (output, files) => {
  const paths = files.map((file) => resolve(file))
  const drafts = await loadDrafts(paths)
  const review = combineDrafts(drafts)

  const protocol = protocolFor(drafts)

  delete review.capture
  if (protocol) review.tasks = protocol.tasks

  review.review = { drafts: paths, digest: digest(drafts) }

  await writeFile(output, JSON.stringify(review, null, 2) + '\n', { flag: 'wx', mode: 0o600 })

  return review
}

const requireReason = (item) => {
  if (typeof item.reason !== 'string' || !item.reason.trim()) throw new Error(`${item.id} needs a reason with evidence for ${item.decision}.`)

  return item.reason.trim()
}

const ownFinding = ({ rule, proof, ...item }) => {
  if (Number(item.priority) !== 1) return item

  const [steps, saw] = [proof?.steps, proof?.saw].map((value) => typeof value === 'string' ? value.trim() : '')

  if (!steps || !saw) throw new Error(`${item.id} is your own P1 and needs proof. Add "proof": { "steps": how to repeat it, "saw": what happened }. Without proof, save it as P2.`)

  return { ...item, proof: { steps, saw }, tags: [...new Set([...(item.tags ?? []), 'Found by AI, not measured'])] }
}

const lockMeasured = (item, source) => {
  if (!source) return ownFinding(item)
  if (!source.rule) return item

  if (source.priority !== 1) return { ...item, priority: source.priority }
  if (item.decision !== 'keep') throw new Error(`${item.id} is a measured P1 and stays in every report. Set decision to keep. If you can prove it wrong, put the proof in "dispute".`)

  const dispute = typeof item.dispute === 'string' && item.dispute.trim()

  return { ...item, priority: 1, title: source.title, measure: source.measure + (dispute ? ' Disputed by the reviewer · ' + dispute : ''), fix: source.fix, rule: source.rule, preview: source.preview }
}

export const finishReview = async (input) => {
  const drafts = await loadDrafts(input.review.drafts)

  if (digest(drafts) !== input.review.digest) throw new Error('The draft set changed. Start a new review with the current files.')

  const original = combineDrafts(drafts)
  const sources = new Map(original.findings.map((item) => [item.id, item]))
  const rows = new Map()
  const kept = []
  const numbers = new Map()

  if (input.target !== original.target) throw new Error('The reviewed target differs from the captured target.')

  for (const raw of input.findings) {
    const item = lockMeasured(raw, sources.get(raw.id))

    if (!item.id || typeof item.id !== 'string' || rows.has(item.id)) throw new Error('Use a unique string id on each finding.')

    rows.set(item.id, item)

    if (sources.has(item.id) && item.decision !== 'keep') continue
    if (!sources.has(item.id) && (/^D\d+$/.test(item.id) || item.decision)) throw new Error(`Unknown draft finding ${item.id}. Use a new id without a decision for a manual finding.`)
    if (!item.measure?.trim() || !item.fix?.trim()) throw new Error(`${item.id} needs evidence and a specific fix.`)

    kept.push(item)
    numbers.set(item.id, kept.length)
  }

  const unresolved = original.findings.filter((source) => !['keep', 'merge', 'dismiss'].includes(rows.get(source.id)?.decision))

  if (unresolved.length) {
    const names = unresolved.map((item) => item.id + ' ' + item.title)

    throw new Error('Review each draft finding. Choose keep, merge or dismiss for ' + names.join(' · '))
  }

  const decisions = original.findings.map(({ id, from, title, measure }) => {
    const item = rows.get(id)
    const { decision } = item
    const reason = decision === 'keep' ? '' : requireReason(item)

    if (decision === 'merge') {
      const target = rows.get(item.into)

      if (!target || (sources.has(item.into) && target.decision !== 'keep')) throw new Error(`${id} must merge directly into a retained finding.`)

      numbers.set(id, numbers.get(item.into))
    }

    return { id, from, title, measure, decision, reason, finding: numbers.get(id) ?? null, ...(sources.get(id).rule && { rule: sources.get(id).rule }) }
  })
  const numberFor = (id) => {
    if (!rows.has(id)) throw new Error(`Unknown finding id ${id} in a check or screenshot.`)

    return numbers.get(id)
  }
  const checks = input.checks.map((check) => ({
    ...check,
    findings: [...new Set(check.findings.map(numberFor).filter(Boolean))].sort((a, b) => a - b),
  }))
  const linked = new Set(checks.flatMap((check) => check.findings))
  const screens = input.screens.map((screen) => {
    const markers = screen.markers.map((marker) => ({ ...marker, finding: numberFor(marker.finding) })).filter((marker) => marker.finding)

    return { ...screen, markers }
  })

  for (const item of kept) {
    if (!linked.has(numbers.get(item.id))) throw new Error(`${item.id} needs a check link.`)
  }

  const counts = drafts.map((draft) => draft.findings.length)
  const coverage = { counts, decisions, titles: kept.map((item) => item.title.trim()) }

  const protocol = protocolFor(drafts)
  const limits = [input.notChecked]

  if (protocol) {
    const tasks = resolveTasks(protocol.simulation, input.tasks, numberFor)

    coverage.protocol = { ...protocol, tasks }
    limits.push(...protocol.gaps, ...tasks.filter(task => task.status === 'blocked').map(task => task.id + ' · ' + task.evidence))
  }

  return { ...input, findings: kept, screens, checks, coverage, notChecked: limits.filter(Boolean).join(' ') }
}

export const validateCoverage = ({ counts, decisions, titles, protocol }, audit) => {
  if (!Array.isArray(counts) || !counts.length || counts.some((count) => !Number.isSafeInteger(count) || count < 0)) throw new Error('Missing draft counts.')
  if (!Array.isArray(decisions) || digest(titles) !== digest(audit.findings.map((item) => item.title))) throw new Error('Review decisions no longer match the report.')

  const seen = new Set()
  const linked = new Set(audit.checks.flatMap((check) => check.findings))

  for (const item of decisions) {
    if (!['keep', 'merge', 'dismiss'].includes(item.decision)) throw new Error('Missing review decision.')
    if (item.decision !== 'keep') requireReason(item)
    if (item.decision === 'dismiss' ? item.finding !== null : !linked.has(item.finding)) throw new Error('Invalid review link.')
    if (!Array.isArray(item.from) || !item.from.length) throw new Error('Missing draft references.')

    for (const key of item.from) {
      const match = /^([1-9]\d*)#([1-9]\d*)$/.exec(key)

      if (!match || !counts[Number(match[1]) - 1] || Number(match[2]) > counts[Number(match[1]) - 1] || seen.has(key)) throw new Error('Invalid or repeated draft reference.')

      seen.add(key)
    }
  }

  if (seen.size !== counts.reduce((sum, count) => sum + count, 0)) throw new Error('Unreviewed draft findings remain.')

  return { counts, decisions, titles, ...(protocol && { protocol: validateProtocol(protocol, audit) }) }
}
