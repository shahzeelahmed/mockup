import { createServer } from 'vite'

import { mockupConfig } from './config.js'

const root = import.meta.dir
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

await server.listen()
console.log(`ready ${slug} ${port}`)
