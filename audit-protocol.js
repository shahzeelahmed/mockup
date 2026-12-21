import { buildAudit } from './audit-rules.js'

const questions = {
  task: 'Trace the main task, prerequisites and defaults. Can the user predict the outcome?',
  layout: 'Check shell gutters, section gaps, hierarchy, alignment and repeated information.',
  responsive: 'Compare phone, intermediate and desktop entry views. Check scrolling, fixed actions and overlap.',
  keyboard: 'Test Tab order, arrow selection, Escape, focus visibility and focus return.',
  semantics: 'Check control names, descriptions, roles, announcements and disabled reasons.',
  input: 'Check empty, invalid, long and corrected input. Does the user know the limits?',
  data: 'Reconcile amounts, units, dates and periods with source data and the final summary.',
  states: 'Distinguish successful, loading, empty and failed live reads. What never loaded?',
  recovery: 'Check error wording, recovery actions, retained input and focus after retry.',
}

export const reviewTasks = (simulation) => {
  const states = new Set(simulation?.cases.map(row => row.state))
  const tasks = Object.entries(questions)

  for (const state of states) {
    tasks.push(['sim-' + state, 'Verify the simulated ' + state + ' state across captured views. Check the main task, feedback and next steps.'])
  }

  return tasks.map(([id, question]) => ({ id, question, status: 'pending', evidence: '', findings: [] }))
}

export const recordCapture = (audit, views, pending, simulation) => {
  audit.capture = {
    views: views.map(view => ({
      name: view.name, settled: view.settled, failures: view.failures,
      steps: view.probes?.length ?? 0, stopped: view.probes?.some(probe => probe.stopped) ?? false,
      checks: buildAudit([view], {}).checks.map(({ name, verdict, measure }) => ({ name, verdict, measure })),
    })),
    pending,
    simulation,
  }

  const candidates = new Map()

  for (const row of simulation?.cases ?? []) {
    for (const finding of row.findings ?? []) {
      const key = JSON.stringify([row.state, finding])

      if (!candidates.has(key)) candidates.set(key, { ...finding, views: [] })

      candidates.get(key).views.push(row.id)
    }
  }

  for (const { priority, check, title, measure, fix, views } of candidates.values()) {
    let group = audit.checks.find(item => item.name === check)

    if (!group) {
      group = { name: check, verdict: 'mixed', measure: '', findings: [] }
      audit.checks.push(group)
    }

    const note = 'Simulated · ' + views.join(', ') + '. ' + measure

    audit.findings.push({ priority, check, title, measure: note, fix, simulated: true })
    group.findings.push(audit.findings.length)
    group.measure = (group.measure + ' ' + note).trim()
    if (group.verdict === 'pass') group.verdict = 'mixed'
  }
}

export const addSweep = (audit, { findings }) => {
  for (const finding of findings) {
    let group = audit.checks.find((item) => item.name === finding.check)

    if (!group) {
      group = { name: finding.check, verdict: 'mixed', measure: '', findings: [] }
      audit.checks.push(group)
    }

    audit.findings.push({ ...finding, simulated: true })
    group.findings.push(audit.findings.length)
    group.measure = (group.measure + ' ' + finding.measure).trim()

    if (finding.priority === 1) group.verdict = 'fail'
    else if (group.verdict === 'pass') group.verdict = 'mixed'
  }
}

export const protocolFor = (drafts) => {
  const captures = drafts.map(draft => draft.capture).filter(Boolean)

  if (!captures.length) return null
  if (captures.length !== drafts.length) throw new Error('Capture all drafts with the same audit version.')

  const views = captures.flatMap(capture => capture.views)
  const names = new Set(views.map(view => view.name))
  const gaps = new Set()

  for (const name of captures.flatMap(capture => capture.pending)) {
    if (!names.has(name)) gaps.add('Missing requested view ' + name + '.')
  }

  const missing = ['dark', 'light'].flatMap(theme => [1440, 390, 1024].map(width => theme + '-' + width)).filter(name => !names.has(name))

  if (missing.length) gaps.add('Standard views absent from this run: ' + missing.join(', ') + '.')

  for (const view of views) {
    if (!view.settled) gaps.add(view.name + ' did not settle.')
    if (view.stopped) gaps.add(view.name + ' interaction sequence stopped early.')
  }

  const simulations = captures.map(capture => capture.simulation).filter(Boolean)
  const [simulation] = simulations

  if (new Set(simulations.map(item => item.hash).filter(Boolean)).size > 1) throw new Error('Simulator builds differ. Capture the current component again.')

  for (const row of simulation?.cases ?? []) {
    if (row.gap) gaps.add(row.id + ' · ' + row.gap)
  }

  return { version: 1, views, gaps: [...gaps], simulation, tasks: reviewTasks(simulation) }
}

export const resolveTasks = (simulation, tasks, numberFor) => {
  const expected = reviewTasks(simulation)
  const rows = new Map(tasks?.map(task => [task.id, task]))

  if (tasks?.length !== expected.length || rows.size !== expected.length) throw new Error('Keep every review task exactly once.')

  return expected.map(({ id }) => {
    const row = rows.get(id)

    if (!row || !['pass', 'issue', 'blocked', 'na'].includes(row.status) || !row.evidence?.trim()) {
      throw new Error(id + ' needs a review status and concrete evidence or a reason it could not be tested.')
    }

    const findings = [...new Set(row.findings.map(numberFor))]

    if (findings.some(item => !item) || (row.status === 'issue') !== Boolean(findings.length)) {
      throw new Error(id + ' must link retained findings only for issue status.')
    }

    return { id, status: row.status, evidence: row.evidence.trim(), findings }
  })
}

export const validateProtocol = (protocol, audit) => {
  if (protocol.version !== 1 || !protocol.views?.length || !Array.isArray(protocol.gaps)) throw new Error('Invalid audit coverage record.')

  const tasks = resolveTasks(protocol.simulation, protocol.tasks, number => Number.isInteger(number) && audit.findings[number - 1] && number)

  for (const name of ['Spacing', 'Typography', 'Contrast', 'Alignment', 'Fit', 'Repetition']) {
    const checks = audit.checks.filter(check => check.name === name)

    if (checks.length !== 1 || !checks[0].measure) throw new Error('Keep one measured ' + name + ' check.')
  }

  for (const check of audit.checks) {
    if (check.findings.length && check.verdict === 'pass') throw new Error(check.name + ' links findings but still says pass.')
    if (check.verdict === 'fail' && !check.findings.length) throw new Error(check.name + ' needs a linked finding or an updated verdict.')
  }

  const linked = new Set(tasks.flatMap(task => task.findings))

  for (let index = 0; index < audit.findings.length; index++) {
    if (!linked.has(index + 1)) throw new Error('Link finding #' + (index + 1) + ' from a review task.')
  }

  return { ...protocol, tasks }
}
