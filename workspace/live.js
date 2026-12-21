import { join } from 'node:path'
import { createServer } from 'vite'

import { mockupConfig } from './config.js'

const root = join(import.meta.dir, '..')
const [slug, port] = Bun.argv.slice(2)

const config = await mockupConfig(root, slug)

config.cacheDir = `${root}/.vite-cache/${slug}`
config.optimizeDeps = { entries: ['index.html'] }
config.base = `/mockups/live/${slug}/`

const watch = {
  usePolling: true,
  interval: 300,
  ignored: ['**/.dist/**', '**/.vite-cache/**', '**/.trash/**', '**/mockup.html', '**/gallery.html', '**/*.webp'],
}

const server = await createServer({ ...config, server: { host: '127.0.0.1', port: Number(port), strictPort: true, hmr: { clientPort: Number(port) }, fs: { allow: [root] }, watch } })

const idleMs = 5 * 60 * 1000
let timer
let requests = 0

const scheduleClose = () => {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    if (requests || server.ws.clients.size) return scheduleClose()

    await server.close()
  }, idleMs)
}

server.httpServer.on('request', (_, response) => {
  requests++
  response.once('close', () => {
    requests--
    scheduleClose()
  })
})
server.ws.on('connection', (socket) => socket.once('close', scheduleClose))

await server.listen()
scheduleClose()
console.log(`ready ${slug} ${port}`)
