import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { validSlug } from '../workspace/rounds.js'

const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const protocol = audit => audit.coverage?.protocol
const tests = audit => new Map((protocol(audit)?.simulation?.cases ?? []).flatMap(row =>
  row.tests.map(test => [test.key, test])))

const compareTests = (before, after) => {
  const first = tests(before)
  const second = tests(after)

  return [...new Set([...first.keys(), ...second.keys()])].map(key => {
    const a = first.get(key)
    const b = second.get(key)
    const status = !a || !b ? 'unverified' : a.pass === b.pass ? (b.pass ? 'passing' : 'failing') : b.pass ? 'now passing' : 'regressed'

    return { key, status, before: a?.measure, after: b?.measure }
  })
}

const compareViews = (before, after) => {
  const checks = audit => {
    const rows = new Map()

    for (const view of protocol(audit)?.views ?? []) {
      for (const check of view.checks) {
        const key = view.name + '/' + check.name
        const entries = rows.get(key) ?? []

        entries.push({ ...check, settled: view.settled, failures: view.failures })
        rows.set(key, entries)
      }
    }

    return rows
  }
  const first = checks(before)
  const second = checks(after)

  return [...new Set([...first.keys(), ...second.keys()])].map(key => {
    const a = first.get(key) ?? []
    const b = second.get(key) ?? []
    const comparable = a.length === 1 && b.length === 1 && a[0].settled && b[0].settled &&
      !Object.keys(a[0].failures ?? {}).length && !Object.keys(b[0].failures ?? {}).length
    const status = comparable ? (a[0].verdict === b[0].verdict ? 'same verdict' : 'changed verdict') : 'unverified'

    return { key, status, before: a, after: b }
  })
}

const describe = (audit, slug) => ({
  slug,
  digest: digest(audit),
  views: protocol(audit)?.views.map(view => view.name) ?? [],
  gaps: protocol(audit)?.gaps ?? [],
  limits: audit.notChecked,
  simulator: protocol(audit)?.simulation?.hash,
})

const decided = (audit, rule) => (audit.coverage?.decisions ?? []).find(item => item.rule === rule)
const sweepOf = audit => protocol(audit)?.simulation

const retest = (item, after) => {
  if (!item.rule || !sweepOf(after)?.tool) return {}

  const again = decided(after, item.rule)

  if (again?.finding) return { status: 'persistent', links: [again.finding], evidence: 'The same check still reports it · ' + again.measure }
  if (again) return { evidence: 'The check still reports it, but the review dismissed it · ' + again.reason }

  return { status: 'resolved', evidence: 'The check ' + item.rule + ' ran again and no longer reports it.' }
}

const originOf = (item, before, after) => {
  if (!item.rule) return 'Found by the reviewer, not by a fixed check. It may have been there before.'
  if (decided(before, item.rule)) return 'Reported before.'
  if (!sweepOf(before)?.tool) return 'The previous audit did not run this check.'
  if (sweepOf(before).tool !== sweepOf(after)?.tool) return 'The audit tool changed between the two runs. It may have been there before.'

  return 'New. The same check ran before and did not report it.'
}

const finding = ({ priority, title, measure, preview }, index) => ({ number: index + 1, priority, title, measure, preview })

export const comparison = (baseline, current, before, after) => {
  if (baseline === current) throw new Error('Use two different published audits.')
  if (!before.target || before.target !== after.target || before.app !== after.app) throw new Error('Compare reports for the same app and target.')

  return {
    target: before.target,
    baseline: describe(before, baseline),
    current: describe(after, current),
    tests: compareTests(before, after),
    views: compareViews(before, after),
    previous: before.findings.map((item, index) => {
      const areas = protocol(before)?.tasks.filter(task => task.findings.includes(index + 1)).map(task => task.id) ?? []
      const rechecks = protocol(after)?.tasks.filter(task => areas.includes(task.id)) ?? []

      return { ...finding(item, index), rechecks, status: 'unverified', links: [], evidence: '', ...retest(item, after) }
    }),
    findings: after.findings.map((item, index) => ({ ...finding(item, index), origin: originOf(item, before, after) })),
  }
}

export const verifyComparison = (expected, input) => {
  if (input.baseline?.digest !== expected.baseline.digest || input.current?.digest !== expected.current.digest) {
    throw new Error('The published reports changed. Start a fresh comparison.')
  }

  const rows = input.previous
  const linked = new Set()
  const counts = { resolved: 0, persistent: 0, partial: 0, unverified: 0 }

  if (rows?.length !== expected.previous.length) throw new Error('Account for each previous finding.')

  for (const [index, row] of rows.entries()) {
    const original = expected.previous[index]

    if (row.number !== original.number || row.title !== original.title) throw new Error('Keep previous finding numbers and titles in order.')
    if (!Object.hasOwn(counts, row.status) || !row.evidence?.trim()) throw new Error('Give a status and fresh evidence or a coverage gap for #' + row.number + '.')

    const open = ['persistent', 'partial'].includes(row.status)

    if (!Array.isArray(row.links) || open !== Boolean(row.links.length)) throw new Error('Link current findings for persistent or partial issues only.')

    for (const number of row.links) {
      if (!Number.isInteger(number) || !expected.findings[number - 1]) throw new Error('Invalid current finding link.')

      linked.add(number)
    }

    counts[row.status]++
  }

  return { counts, newlyReported: expected.findings.filter(item => !linked.has(item.number)).map(item => item.number) }
}

export const comparePublished = async (root, baseline, current, file, verify) => {
  if (![baseline, current].every(slug => slug && validSlug(slug)) || !file) throw new Error('Provide two audit slugs and a comparison file.')

  const load = slug => Bun.file(root + '/audits/' + slug + '/audit.json').json()
  const result = comparison(baseline, current, await load(baseline), await load(current))

  if (verify) {
    const summary = verifyComparison(result, await Bun.file(file).json())

    console.log('Previous findings', summary.counts)
    console.log('Unlinked current findings (onset unknown)', summary.newlyReported)
  } else {
    await writeFile(file, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    const known = result.previous.filter(item => item.status !== 'unverified').length

    for (const item of result.findings.filter(row => !row.origin.startsWith('Reported'))) console.log('#' + item.number + ' ' + item.title + ' · ' + item.origin)

    console.log(known + ' of ' + result.previous.length + ' previous findings were retested by the same fixed check.')
    console.log(result.previous.length + ' previous findings need verification in ' + file + '. Use persistent or partial with links, resolved with retest evidence, or unverified with a reason.')
  }

  const changedViews = result.views.filter(check => check.status === 'changed verdict')

  console.log(result.views.length + ' view checks, ' + changedViews.length + ' changed verdicts, ' + result.views.filter(check => check.status === 'unverified').length + ' unverified.')

  const changed = result.tests.filter(test => test.status !== 'passing')

  console.log(result.tests.length + ' simulator checks compared. Missing evidence stays unverified.')

  for (const test of changed) console.log(test.status + ' · ' + test.key)
}
