import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { simulatorPath } from '../audit/scenarios.js'

const root = join(import.meta.dir, '..')
const dashboard = process.env.CENTRAL_DASHBOARD || homedir() + '/pilot/benches/test-bench/apps/central/dashboard'

export const simulatorFile = async (profile) => {
  const path = root + simulatorPath(profile)
  const file = Bun.file(path)

  if (!existsSync(dashboard + '/src')) {
    if (await file.exists()) return file

    throw new Error('No dashboard source or preview available')
  }

  const built = await file.exists() ? file.lastModified : 0
  const stale = async (cwd, pattern) => {
    for await (const name of new Bun.Glob(pattern).scan({ cwd, absolute: true })) {
      if (Bun.file(name).lastModified > built) return true
    }

    return false
  }

  const used = Bun.file(path + '.inputs.json')
  const isUsedStale = async () => {
    if (!(await used.exists())) return stale(dashboard, 'src/**/*.{ts,vue,css,js,svg}')

    const files = await used.json()

    return files.some((name) => !existsSync(name) || Bun.file(name).lastModified > built)
  }
  const inputs = ['simulator/build.js', 'audit/page.js', 'audit/rules.js']

  if (built && inputs.every((file) => Bun.file(root + '/' + file).lastModified <= built) && !(await stale(root, 'simulator/**/*')) && !(await isUsedStale())) return file

  const child = Bun.spawn(['bun', '--smol', 'simulator/build.js', profile.id], { cwd: root, env: { ...process.env, RAYON_NUM_THREADS: '2' }, stdout: 'inherit', stderr: 'inherit' })

  if (await child.exited) throw new Error('Could not build component preview')

  return Bun.file(path)
}

const fonts = new Map()
const served = new Map()

export const galleryPreview = async (file, origin) => {
  const key = file.name + ':' + file.lastModified + ':' + origin

  if (served.has(key)) return served.get(key)

  const html = (await file.text())
    .replace(/url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/g, (match, data) => {
      const name = Bun.hash(data).toString(36) + '.woff2'

      fonts.set(name, Buffer.from(data, 'base64'))

      return 'url(' + origin + '/.dist/fonts/' + name + ')'
    })
    .replace("font-src data:", 'font-src data: ' + origin)

  served.clear()
  served.set(key, html)

  return html
}

export const previewFont = (pathname) => fonts.get(pathname.match(/^\/\.dist\/fonts\/([a-z0-9]+\.woff2)$/)?.[1])
