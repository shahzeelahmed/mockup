import { $ } from 'bun'

import { comparePublished } from './audit/comparison.js'
import { startReview } from './audit/decisions.js'
import { saveAudit } from './audit/library.js'
import { saveInspo } from './workspace/inspos.js'
import { checkRound, isGatedStatus, printCheck } from './workspace/round-check.js'
import {
  initializeMetadata,
  listDirectories,
  readRounds,
  statuses,
  trashRound,
  validSlug,
  writeGallery,
  writeJson,
} from './workspace/rounds.js'

const root = import.meta.dir
const [command, slug, value, ...options] = Bun.argv.slice(2)
const usage =
  'Usage: bun manage.js index | fork <slug> <new-slug> | status <slug> <status> | inspo <slug> <metadata.json> | review <reviewed.json> <draft.json> [...] | compare <previous> <current> <comparison.json> [--verify] | audit <slug> <reviewed.json> [--static] | check <slug> | accept <slug> <finding title> | delete <slug>'

const designFile = (round) => `${root}/mockups/${round}/design.json`

const forkRound = async (source, target) => {
  if (!validSlug(target)) throw new Error('Provide a kebab-case destination slug')

  const destination = `${root}/mockups/${target}`

  if ((await listDirectories(`${root}/mockups`, '*')).includes(target)) throw new Error('Destination already exists')

  await $`cp -r ${root}/mockups/${source.slug} ${destination}`
  await $`rm -f ${destination}/mockup.html ${destination}/thumbnail.png`

  const { slug, built, customBuilder, thumbnail, createdAt, ...metadata } = source

  await writeJson(designFile(target), {
    ...metadata,
    parent: slug,
    version: source.version + 1,
    status: 'exploring',
    objective: '',
    feedback: '',
    selectedVariant: '',
  })
}

const findRound = async () => {
  if (!validSlug(slug)) throw new Error('Invalid slug')

  const round = (await readRounds(root)).find((item) => item.slug === slug)

  if (!round) throw new Error('Unknown mockup')

  return round
}

if (command === 'compare') {
  if (!options.length || options.length > 2 || (options.length === 2 && options[1] !== '--verify')) throw new Error(usage)

  await comparePublished(root, slug, value, options[0], options[1] === '--verify')
  process.exit(0)
}

if (command === 'review') {
  if (!slug || !value) throw new Error('Usage: bun manage.js review <reviewed.json> <draft.json> [...]')

  const report = await startReview(slug, [value, ...options])

  console.log(`${report.findings.length} candidates in ${slug}. Keep each id. Choose keep, merge with into and reason, or dismiss with reason. Add manual findings with new ids and check links.`)
  if (report.tasks) console.log(report.tasks.length + ' review tasks. Set status pass, issue, blocked or na with evidence. Link findings by id for issue only.')
  process.exit(0)
}

await initializeMetadata(root)

if (command === 'inspo') {
  if (!value) throw new Error('Usage: bun manage.js inspo <slug> <metadata.json>')

  await saveInspo(root, slug, await Bun.file(value).json())
} else if (command === 'audit') {
  if (!value) throw new Error('Usage: bun manage.js audit <slug> <audit.json>')

  if (options.length && (options.length !== 1 || options[0] !== '--static')) throw new Error(usage)

  const report = await Bun.file(value).json()

  if (report.capture) throw new Error('Review the browser draft before publication.')

  if (!report.review && !report.coverage && !options.includes('--static')) {
    throw new Error('Start with bun manage.js review <new-file.json> <draft.json> [...] and resolve each candidate. For a standalone report without browser drafts, use --static.')
  }

  await saveAudit(root, slug, report)
} else if (command === 'fork') {
  await forkRound(await findRound(), value)
} else if (command === 'status') {
  await findRound()

  if (!statuses.includes(value)) throw new Error(`Status must be: ${statuses.join(', ')}`)

  const metadata = await Bun.file(designFile(slug)).json()

  if (isGatedStatus(value)) {
    const result = await checkRound(root, slug, metadata)

    printCheck(result)

    if (result.blocking.length) throw new Error(`${slug} stays ${metadata.status}: fix or accept the findings above`)
  }

  await writeJson(designFile(slug), { ...metadata, status: value })
} else if (command === 'check') {
  await findRound()

  const result = await checkRound(root, slug, await Bun.file(designFile(slug)).json())

  printCheck(result)
  process.exitCode = result.blocking.length ? 1 : 0
} else if (command === 'accept') {
  await findRound()

  if (!value) throw new Error('Usage: bun manage.js accept <slug> "<finding title>"')

  const metadata = await Bun.file(designFile(slug)).json()

  await writeJson(designFile(slug), { ...metadata, accepted: [...new Set([...(metadata.accepted ?? []), value])] })
} else if (command === 'delete') {
  await trashRound(root, slug)
} else if (command !== 'index') {
  throw new Error(usage)
}

if (await writeGallery(root)) console.log('Workspace updated')
else console.log('Workspace updated; no gallery.html, so the gallery was not written')
