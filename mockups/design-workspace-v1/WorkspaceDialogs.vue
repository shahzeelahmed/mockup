<template>
  <Dialog v-model="open" :title="title" :size="mode === 'compare' || mode === 'preview' ? '7xl' : '3xl'">
    <template #title>
      <div class="dialog-title"><h3 class="text-2xl-semibold leading-6 text-ink-gray-8">{{ title }}</h3><Badge v-if="mode === 'preview'" theme="blue" :label="`Round ${round.version} · ${titleCase(round.status)}`" /><Switch v-if="mode === 'compare' || mode === 'preview'" v-model="grid" class="ml-auto mr-2" label="Grid" size="sm" control-position="start" /><Tabs v-if="mode === 'compare' || mode === 'preview'" v-model="layout" aria-label="Design layout"><TabList variant="subtle" size="sm"><TabTrigger value="stack"><template #prefix><span class="lucide-rows-2 size-3.5" /></template>Vertical</TabTrigger><TabTrigger value="row"><template #prefix><span class="lucide-columns-2 size-3.5" /></template>Horizontal</TabTrigger></TabList></Tabs><Button v-if="mode === 'compare' || mode === 'preview'" variant="ghost" :icon="maximized ? 'lucide-minimize-2' : 'lucide-maximize-2'" :aria-label="maximized ? 'Exit full screen' : 'Full screen'" @click="toggleMaximized" /></div>
    </template>
    <template #default>
      <template v-if="mode === 'preview'"><div class="preview-frame"><iframe class="full-preview" :src="previewUrl(round)" :title="`${round.title} preview`" @load="syncFrameTheme" /></div></template>
      <div v-else-if="mode === 'compare'" class="comparison">
        <section v-for="(_, index) in choices" :key="index">
          <FormControl type="select" :aria-label="`Comparison ${index + 1} round`" v-model="choices[index]" :options="roundOptions" />
          <div class="preview-frame"><iframe :key="choices[index]" :src="`/mockups/${choices[index]}/mockup.html`" :title="`Comparison ${index + 1} preview`" @load="syncFrameTheme" /></div>
        </section>
      </div>
      <div v-else-if="mode === 'notes'" class="notes-content"><p v-if="loading" role="status">Loading round notes…</p><p v-else-if="error" role="alert">{{ error }}</p><pre v-else>{{ notes }}</pre></div>
      <div v-else-if="mode === 'command'" class="command-content"><p>Run this in your Frappe Mockup folder to edit this round with live updates.</p><code>bun dev {{ round.slug }}</code><p v-if="round.customBuilder">This round has a custom builder. Use its local build instructions in the round notes.</p><Button :label="copied ? 'Copied' : 'Copy command'" icon-left="lucide-copy" @click="copyCommand" /><p v-if="error" role="alert">{{ error }}</p></div>
    </template>
  </Dialog>
</template>
<script setup>
import { computed, nextTick, ref, watch, watchEffect } from 'vue'
import { Badge, Button, Dialog, FormControl, Switch, Tabs, TabList, TabTrigger } from 'frappe-ui'
import { notesUrl, previewUrl, titleCase } from './data'
const props = defineProps({ theme: { type: String, default: 'dark' } })
const open = ref(false), mode = ref('preview'), round = ref(null), project = ref(null)
const choices = ref([]), notes = ref(''), error = ref(''), loading = ref(false), copied = ref(false)
const maximized = ref(false), layout = ref('stack'), grid = ref(false)
watchEffect(() => document.documentElement.classList.toggle('dialog-maximized', open.value && maximized.value))
watchEffect(() => { if (!open.value) { maximized.value = false; layout.value = 'stack'; grid.value = false } })
const gridStyle = `
  [data-gallery-grid] :has(> figure:not(figure figure)), [data-gallery-layout='row'] :has(> figure:not(figure figure)) { display: grid !important; gap: 24px !important; max-width: none !important; }
  [data-gallery-layout] figure:not(figure figure) > :not(figcaption) { zoom: var(--gallery-zoom, 1); }
  [data-gallery-layout='stack']:not([data-gallery-grid]) :has(> figure:not(figure figure)) { max-width: 100%; }
  [data-gallery-layout='stack'][data-gallery-grid] :has(> figure:not(figure figure)) { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
  [data-gallery-layout='stack'][data-gallery-grid] :has(> figure:not(figure figure)) > :not(figure) { grid-column: 1 / -1; }
  [data-gallery-layout='row'] :has(> figure:not(figure figure)) { grid-template-columns: none !important; grid-auto-flow: column !important; grid-auto-columns: max-content; overflow-x: auto; }
  [data-gallery-layout='row'] figure:not(figure figure) { width: 1200px; align-self: start; }
  [data-gallery-layout='row'] figure:not(figure figure):has(.app-twin, .board, [class~="w-[1440px]"], [data-lazy-placeholder]) { width: max-content; }
  [data-gallery-layout='row'][data-gallery-grid] :has(> figure:not(figure figure)) { grid-template-rows: repeat(2, max-content); }
  [data-gallery-layout='row'] :has(> figure:not(figure figure)) > :not(figure) { display: none !important; }
`
const frames = () => document.querySelectorAll('.full-preview, .comparison iframe')
const paddingOf = element => {
  const style = getComputedStyle(element)

  return parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
}
const fitBoards = (doc, wide) => {
  const boards = [...doc.querySelectorAll('.board')]

  boards.forEach(board => board.style.removeProperty('width'))

  if (!wide || !boards.length) return

  const tallness = () => Math.max(...boards.map(board => board.offsetHeight / board.offsetWidth))

  for (let width = 1840; width <= 9040 && tallness() > 0.6; width += 600) boards.forEach(board => board.style.setProperty('width', `${width}px`))

  boards.forEach(board => {
    const left = board.getBoundingClientRect().left
    const right = Math.max(...[...board.children].map(child => child.getBoundingClientRect().right))

    board.style.setProperty('width', `${Math.ceil(right - left + parseFloat(getComputedStyle(board).paddingRight))}px`)
  })
}
const roomFor = box => box.parentElement.clientWidth - paddingOf(box.parentElement) - paddingOf(box)
function applyGrid(frame) {
  const doc = frame.contentDocument
  if (!doc?.head) return
  if (!doc.getElementById('gallery-grid')) doc.head.insertAdjacentHTML('beforeend', `<style id="gallery-grid">${gridStyle}</style>`)
  const root = doc.documentElement
  root.setAttribute('data-gallery-layout', layout.value)
  root.removeAttribute('data-gallery-grid')
  root.style.setProperty('--gallery-zoom', '1')
  const isPending = element => element.matches('[data-lazy-placeholder]') || !!element.querySelector('[data-lazy-placeholder]')
  const figures = [...doc.querySelectorAll('figure:not(figure figure)')]
  const rendered = figures.filter(figure => !isPending(figure))
  if (!rendered.length) {
    frame.gridTries = (frame.gridTries ?? 0) + 1
    if (frame.gridTries < 50) setTimeout(() => applyGrid(frame), 100)
    return
  }
  frame.gridTries = 0
  fitBoards(doc, layout.value === 'row')
  const contentHeight = figure => Math.max(...[...figure.children].map(child => child.getBoundingClientRect().bottom)) - figure.getBoundingClientRect().top
  const tallest = Math.max(...rendered.map(contentHeight))
  const widest = Math.max(...rendered.flatMap(figure => [...figure.children].filter(child => child.tagName !== 'FIGCAPTION').map(child => child.offsetWidth)))
  const rows = grid.value ? 2 : 1
  const zoom = layout.value === 'row' ? (frame.clientHeight - 120 - 24 * (rows - 1)) / rows / tallest : grid.value ? (frame.clientWidth - 112) / 2 / widest : roomFor(figures[0].parentElement) / widest
  root.toggleAttribute('data-gallery-grid', grid.value)
  root.style.setProperty('--gallery-zoom', String(Math.min(1, zoom)))
}
watch([layout, grid], () => nextTick(() => frames().forEach(applyGrid)))
watch(maximized, () => setTimeout(() => frames().forEach(applyGrid), 340))
function toggleMaximized() {
  const panel = document.querySelector('.dialog-content')
  const first = panel?.getBoundingClientRect()
  maximized.value = !maximized.value
  if (!panel || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  nextTick(() => {
    const last = panel.getBoundingClientRect()
    const from = `translate(${first.left - last.left}px, ${first.top - last.top}px) scale(${first.width / last.width}, ${first.height / last.height})`
    panel.classList.add('resizing')
    panel.animate([{ transform: from }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.23, 1, .32, 1)' }).finished.finally(() => panel.classList.remove('resizing'))
  })
}
let notesRequest = 0
const title = computed(() => mode.value === 'compare' ? `Compare ${project.value?.title}` : mode.value === 'notes' ? `Round ${round.value?.version} notes` : mode.value === 'command' ? 'Live preview' : titleCase(round.value?.title || 'Preview'))
const roundOptions = computed(() => project.value?.history.filter(item => item.built).map(item => ({ value: item.slug, label: `Round ${item.version} · ${titleCase(item.status)}` })) || [])
function show(nextMode, item) {
  mode.value = nextMode; error.value = ''; copied.value = false
  if (nextMode === 'compare') {
    project.value = item
    choices.value = item.history.filter(entry => entry.built).slice(0, 2).map(entry => entry.slug)
  } else round.value = item
  open.value = true
  if (nextMode === 'notes') loadNotes(item)
}
async function loadNotes(item) {
  const request = ++notesRequest
  loading.value = true; notes.value = ''
  try {
    const response = await fetch(notesUrl(item))
    if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error('Notes unavailable')
    const text = await response.text()
    if (request === notesRequest) notes.value = text
  } catch (exception) {
    if (request === notesRequest) error.value = 'Could not load these notes. Try reopening them.'
    console.error('Could not load round notes', exception)
  } finally { if (request === notesRequest) loading.value = false }
}
async function copyCommand() {
  try { await navigator.clipboard.writeText(`bun dev ${round.value.slug}`); copied.value = true }
  catch { error.value = 'Copy unavailable. Select the command above to copy it.' }
}
function syncFrameTheme(event) {
  const frame = event.target.contentDocument
  frame?.documentElement.setAttribute('data-theme', props.theme)
  if (frame?.body) frame.body.style.background = 'var(--surface-base)'
  applyGrid(event.target)
  trackFade(event.target)
  event.target.classList.add('loaded')
}
function trackFade(frame) {
  const view = frame.contentWindow
  const page = frame.contentDocument?.scrollingElement
  if (!view || !page) return
  const update = () => {
    frame.style.setProperty('--fade-top', page.scrollTop > 0 ? '32px' : '0px')
    frame.style.setProperty('--fade-bottom', page.scrollTop + page.clientHeight < page.scrollHeight - 1 ? '32px' : '0px')
  }
  view.addEventListener('scroll', update, { passive: true })
  view.addEventListener('resize', update)
  update()
}
defineExpose({ show })
</script>
