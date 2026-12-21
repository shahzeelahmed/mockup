import { homedir } from 'node:os'
import { profiles, simulatorPath } from '../audit/scenarios.js'
import { join } from 'node:path'
import { rename } from 'node:fs/promises'
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'

const root = join(import.meta.dir, '..')
const simulator = join(root, 'simulator')
const dashboard = process.env.CENTRAL_DASHBOARD || join(homedir(), 'pilot/benches/test-bench/apps/central/dashboard')
const source = join(dashboard, 'src')
const ui = join(dashboard, 'node_modules/frappe-ui')
const { default: preset } = await import(join(ui, 'tailwind/index.js'))
const { lucideIconsPlugin } = await import(join(ui, 'vite/lucideIconsPlugin.js'))

const buildProfile = async (profile) => {
  const result = await build({
    root: dashboard,
    configFile: false,
    publicDir: false,
    envFile: false,
    cacheDir: join(root, '.vite-cache/simulator'),
    logLevel: 'error',
    plugins: [vue(), lucideIconsPlugin()],
    resolve: {
      alias: [
        ...(profile.component ? [
          { find: 'simulated/component', replacement: join(source, profile.component.replace(/^@\//, '')) },
          { find: /^simulated\/(page|fixtures)$/, replacement: join(simulator, 'recorded') + '/$1.js' },
        ] : []),
        { find: /^simulated\//, replacement: join(root, profile.folder) + '/' },
        ...profile.mock.map((name) => ({ find: '@/composables/' + name, replacement: join(simulator, 'context.js') })),
        { find: /^@\/components\/billing\/(PaymentMethodFlow|TrialBillingBanner)\.vue$/, replacement: join(simulator, 'inactive.js') },
        { find: '@', replacement: source },
      ],
      dedupe: ['vue', 'vue-router', 'reka-ui', 'frappe-ui', '@vueuse/core'],
    },
    css: {
      postcss: {
        plugins: [
          tailwindcss({
            presets: [preset],
            content: [source + '/**/*.{ts,vue}', simulator + '/**/*.{vue,js}', ui + '/{src,experimental,frappe}/**/*.{js,ts,vue}'],
          }),
          autoprefixer(),
        ],
      },
    },
    build: {
      write: false,
      cssCodeSplit: false,
      assetsInlineLimit: Number.MAX_SAFE_INTEGER,
      modulePreload: false,
      rolldownOptions: {
        input: join(simulator, 'entry.js'),
        output: { codeSplitting: false, format: 'es' },
      },
    },
  })
  const chunk = result.output.find((file) => file.type === 'chunk')
  const js = chunk.code
  const inputs = chunk.moduleIds.map((id) => id.split('?')[0]).filter((id) => id.startsWith(source + '/'))
  const fullCss = result.output.find((file) => file.fileName.endsWith('.css')).source
  const familyOf = (value) => value.trim().replace(/^["']|["']$/g, '')
  const families = new Set(fullCss.replace(/@font-face\{[^}]*\}/g, '').match(/font-family:[^;}]+/g)?.flatMap((rule) => rule.slice(12).split(',').map(familyOf)))
  const css = fullCss.replace(/@font-face\{[^}]*\}/g, (face) => families.has(familyOf(face.match(/font-family:([^;}]+)/)?.[1] ?? '')) ? face : '')
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'"
  const html = `<!doctype html><html lang="en" data-scenario="__SCENARIO__" data-theme="__THEME__"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><style>${css}</style></head><body><div id="app"></div><script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
  const output = join(root, simulatorPath(profile))

  const temp = output + '.' + process.pid + '.tmp'

  await Bun.write(temp, html)
  await Bun.write(output + '.inputs.json', JSON.stringify([...new Set(inputs)]))
  await rename(temp, output)
  console.log('Built ' + profile.title + ' preview')
}

for (const profile of profiles) {
  if (!Bun.argv[2] || profile.id === Bun.argv[2]) await buildProfile(profile)
}
