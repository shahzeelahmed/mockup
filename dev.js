import { createServer } from 'vite'
import http from 'node:http'
import { profiles, simulatorPath } from './audit/scenarios.js'
import { galleryPreview, previewFont, simulatorFile } from './simulator/cache.js'
import { mockupConfig } from './workspace/config.js'
import { trashRound, writeGallery } from './workspace/rounds.js'
const root = import.meta.dir
const slug = Bun.argv[2] ?? 'design-workspace-v1'
const galleryDir = `${root}/mockups/design-workspace-v1`
const gallerySource = /\/mockups\/design-workspace-v1\/[^/]+\.(vue|js|css)$/

const simulatorBuilds = new Map()
const gallerySettings = ['audit/scenarios.js', 'simulator/profile.json', 'simulator/billing/profile.json', 'simulator/recorded/index.js', 'simulator/examples.js'].map((file) => root + '/' + file)

const galleryStale = async () => {
  const built = Bun.file(`${root}/gallery.html`)

  if (!(await built.exists())) return true

  const sources = await Array.fromAsync(new Bun.Glob('*.{vue,js,css}').scan({ cwd: galleryDir }))

  const files = [...gallerySettings, ...sources.map(file => galleryDir + '/' + file)]

  return files.some(file => Bun.file(file).lastModified > built.lastModified)
}

const buildGallery = () => Bun.spawn(['bun', 'workspace/build-gallery.js'], { cwd: root, stdout: 'inherit', stderr: 'inherit' }).exited

let galleryTimer
const port = Number(process.env.PORT ?? 4818)

let nextLivePort = port + 1

const liveRounds = new Map()

const startLiveRound = async (slug) => {
  const livePort = nextLivePort++
  const child = Bun.spawn(['bun', 'workspace/live.js', slug, String(livePort)], { cwd: root, stdout: 'pipe', stderr: 'inherit' })
  const reader = child.stdout.getReader()
  const decoder = new TextDecoder()

  const readChunk = async () => {
    const { value, done } = await reader.read()

    if (done) return null

    const text = decoder.decode(value)

    process.stdout.write(text)

    return text
  }

  const drain = async () => {
    while ((await readChunk()) !== null);
  }

  for (;;) {
    const text = await readChunk()

    if (text === null) throw new Error(`Live server for ${slug} exited`)
    if (text.includes(`ready ${slug}`)) break
  }

  drain()
  child.exited.then(() => liveRounds.delete(slug))

  return { port: livePort, child }
}

const liveRoundPort = async (slug) => {
  if (!liveRounds.has(slug)) liveRounds.set(slug, startLiveRound(slug).catch((error) => {
    liveRounds.delete(slug)
    throw error
  }))

  const { port } = await liveRounds.get(slug)

  return port
}

const liveSlug = (url) => new URL(url, 'http://localhost').pathname.match(/^\/mockups\/live\/([a-z0-9-]+)(\/.*)?$/)

const proxyLiveRequest = (request, response, port) => {
  const upstream = http.request({ host: '127.0.0.1', port, path: request.url, method: request.method, headers: request.headers }, (reply) => {
    response.writeHead(reply.statusCode, reply.headers)
    reply.pipe(response)
  })

  upstream.on('error', (error) => {
    response.statusCode = 502
    response.end(error.message)
  })
  request.pipe(upstream)
}

const stopLiveRounds = async () => {
  for (const round of liveRounds.values()) (await round.catch(() => null))?.child.kill()

  process.exit()
}

process.on('SIGINT', stopLiveRounds)
process.on('SIGTERM', stopLiveRounds)

const queueGalleryBuild = () => {
  clearTimeout(galleryTimer)
  galleryTimer = setTimeout(buildGallery, 300)
}

if (await galleryStale()) await buildGallery()
else await writeGallery(root)

const config = await mockupConfig(root, slug)
config.cacheDir = `${root}/.vite-cache/${slug}`
config.optimizeDeps = { entries: ['index.html'] }
config.plugins.push({ name: 'workspace-gallery', configureServer(server) {
  server.middlewares.use(async (request, response, next) => {
    const pathname = new URL(request.url, 'http://localhost').pathname
    const simulated = profiles.find((profile) => simulatorPath(profile) === pathname)
    const previewFontFile = previewFont(pathname)

    if (previewFontFile) {
      response.setHeader('Content-Type', 'font/woff2')
      response.setHeader('Access-Control-Allow-Origin', '*')
      response.setHeader('Cache-Control', 'public, max-age=31536000, immutable')

      return response.end(previewFontFile)
    }

    if (simulated) {
      response.setHeader('Content-Type', 'text/plain; charset=utf-8')
      response.setHeader('Cache-Control', 'no-store')

      try {
        if (!simulatorBuilds.has(simulated.id)) simulatorBuilds.set(simulated.id, simulatorFile(simulated).finally(() => simulatorBuilds.delete(simulated.id)))

        const file = await simulatorBuilds.get(simulated.id)

        return response.end(await galleryPreview(file, 'http://' + request.headers.host))
      } catch (error) {
        console.error(error.message)
        response.statusCode = 503
        return response.end('Component preview unavailable')
      }
    }

    const isPage = request.headers.accept?.includes('text/html')
    if (isPage && /^\/(audits|inspos)(\/[a-z0-9-]+)?\/?$/.test(pathname)) request.url = '/'
    if (pathname === '/mockups') {
      response.statusCode = 301
      response.setHeader('Location', '/mockups/')
      return response.end()
    }
    if (!pathname.startsWith('/mockups/')) return next()
    const font = pathname.match(/^\/mockups\/fonts\/([\w.-]+)$/)
    if (font) {
      const file = Bun.file(`${root}/fonts/${font[1]}`)
      if (!(await file.exists())) return next()
      response.setHeader('Content-Type', file.type)
      return response.end(await file.bytes())
    }
    const live = liveSlug(request.url)
    if (live) {
      if (!(await Bun.file(`${root}/mockups/${live[1]}/Mockup.vue`).exists())) {
        response.statusCode = 404
        return response.end()
      }
      if (!live[2]) {
        response.statusCode = 301
        response.setHeader('Location', `/mockups/live/${live[1]}/${new URL(request.url, 'http://localhost').search}`)
        return response.end()
      }
      try {
        return proxyLiveRequest(request, response, await liveRoundPort(live[1]))
      } catch (error) {
        response.statusCode = 500
        return response.end(error.message)
      }
    }
    if (request.method === 'DELETE' && pathname.startsWith('/mockups/api/rounds/')) {
      try {
        await trashRound(root, decodeURIComponent(pathname.slice('/mockups/api/rounds/'.length)))
        await writeGallery(root)
        response.statusCode = 204
        return response.end()
      } catch (error) {
        response.statusCode = 400
        return response.end(error.message)
      }
    }
    const upload = pathname.match(/^\/mockups\/api\/thumbnails\/([a-z0-9-]+)\/(dark|light)$/)
    if (request.method === 'POST' && upload) {
      const [, round, theme] = upload
      const bytes = Buffer.concat(await Array.fromAsync(request))
      if (!(await Bun.file(`${root}/mockups/${round}/mockup.html`).exists()) || bytes.length > 2_000_000) {
        response.statusCode = 400
        return response.end()
      }
      await Bun.write(`${root}/mockups/${round}/thumbnail-${theme}.webp`, bytes)
      response.statusCode = 204
      return response.end()
    }
    const thumbnail = pathname.match(/^\/mockups\/([a-z0-9-]+)\/thumbnail-(dark|light)\.webp$/)
    if (thumbnail) {
      const image = Bun.file(`${root}/mockups/${thumbnail[1]}/thumbnail-${thumbnail[2]}.webp`)
      if (!(await image.exists())) {
        response.statusCode = 404
        return response.end()
      }
      response.setHeader('Content-Type', 'image/webp')
      response.setHeader('Cache-Control', 'no-cache')
      return response.end(await image.bytes())
    }
    const target = pathname === '/mockups/' ? 'index.html' : decodeURIComponent(pathname.slice(9))
    if (!/^(index|[a-z0-9-]+\/mockup)\.html$/.test(target)) return next()
    const file = Bun.file(`${root}/mockups/${target}`)
    if (!(await file.exists())) return next()
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    response.end(await file.bytes())
  })
  server.watcher.on('change', file => {
    if (gallerySource.test(file) || gallerySettings.includes(file)) return queueGalleryBuild()
    if (file.endsWith('/design.json') || file.endsWith('/notes.md') || file.endsWith('/inspo.json')) writeGallery(root)
  })
} })
const watch = {
  usePolling: true,
  interval: 300,
  ignored: ['**/.dist/**', '**/.vite-cache/**', '**/.trash/**', '**/mockup.html', '**/gallery.html', '**/*.webp'],
}

const server = await createServer({ ...config, server: { host: '127.0.0.1', port, strictPort: true,
  fs: { allow: [root] }, watch } })
await server.listen()
console.log(`Gallery: http://127.0.0.1:${port}/mockups/\nLive ${slug}: http://127.0.0.1:${port}/`)
