<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { Button, Select, TabButtons } from 'frappe-ui'
import AuditMarker from './AuditMarker.vue'
import FindingDetails from './FindingDetails.vue'
import FindingBadges from './FindingBadges.vue'
import LiveChecklist from './LiveChecklist.vue'
import { forgetMarkers, vReveal, scrollBehavior } from './motion'
import { examples } from '../../simulator/examples.js'
import { profileFor, profiles, simulatorPath, sizes } from '../../audit/scenarios.js'

const props = defineProps({ theme: String, audit: Object })
const emit = defineEmits(['back', 'report'])
const params = new URLSearchParams(location.search)
const profile = profileFor(props.audit?.simulator ?? params.get('simulate')) ?? profiles[0]
const scenarios = profile.states
const samples = profile === profiles[0] ? examples : []
const clamp = (value) => Math.min(2560, Math.max(280, Math.round(Number(value) || 1024)))
const state = ref(scenarios.find((item) => item.value === params.get('state'))?.value ?? profile.initial)
const width = ref(clamp(params.get('width') ?? (innerWidth < 600 ? 390 : 1024)))
const height = ref(sizes[width.value] ?? 768)
const theme = ref(['dark', 'light'].includes(params.get('theme')) ? params.get('theme') : props.theme)
const initial = (props.audit?.findings || samples)[Number(params.get('finding')) - 1]?.preview
const active = ref(initial ? Number(params.get('finding')) : null)
const isDesktop = (value) => value >= 1280 && value <= 1440
const fullWidth = ref(!params.has('width') && (!initial || (isDesktop(initial.width) && innerWidth >= 1700)))

if (initial) {
  state.value = initial.state
  width.value = initial.width
  height.value = sizes[initial.width] ?? 768
}

const widthInput = ref(width.value)
const hovered = ref(null)
const showPins = ref(true)
const tab = ref('findings')
const fit = ref(true)
const stage = ref(null)
const frame = ref(null)
const template = shallowRef('')
const initialTheme = ref(theme.value)
const revision = ref(0)
const ready = ref(false)
const error = ref('')
const notice = ref('')
const requests = ref([])
const layout = shallowRef(null)
const results = shallowRef(null)
const measuring = computed(() => results.value?.revision !== revision.value || results.value?.width !== width.value || results.value?.theme !== theme.value)
const room = ref({ width: 1000, height: 700 })
const morphing = ref(false)
const drag = shallowRef(null)
const scene = computed(() => scenarios.find((item) => item.value === state.value))
const dimensions = [
  { value: 'full', label: 'Full width' },
  ...Object.entries(sizes).map(([value, h]) => ({ value: Number(value), label: value + ' × ' + h })),
]
const preset = computed(() => fullWidth.value ? 'full' : sizes[width.value] === height.value ? width.value : null)
const scale = computed(() => fit.value ? Math.max(.1, Math.min(1, room.value.width / width.value, room.value.height / height.value)) : 1)
const frameStyle = computed(() => ({ width: 100 / scale.value + '%', height: 100 / scale.value + '%', transform: 'scale(' + scale.value + ')' }))
const findings = computed(() => (props.audit?.findings || samples).map((row, i) => ({ ...row, n: i + 1 })))
const current = computed(() => findings.value.find((row) => row.n === (hovered.value ?? active.value)))
const fitsWidth = (preview) => preview.width === width.value || (isDesktop(preview.width) && width.value >= 1280)
const matchesPreview = (preview) => preview?.state === state.value && fitsWidth(preview)
const contextFor = ({ preview, guided }) => {
  if (!preview) return 'Read finding'

  const scene = scenarios.find((item) => item.value === preview.state)
  const action = matchesPreview(preview) ? 'View' : 'Replay'
  const recorded = props.audit && !guided ? 'Recorded in ' + preview.theme + ' mode' : ''

  return [action, scene.label, preview.width + 'px', recorded].filter(Boolean).join(' · ')
}
const markers = computed((previous) => {
  const view = layout.value
  const pins = []
  const other = []

  if (!showPins.value) return { pins, other }
  if (drag.value) return previous ?? { pins, other }
  if (!view) return { pins, other: previous?.other ?? other }
  if (view.width !== width.value || view.height !== height.value) return previous ?? { pins, other }

  const s = scale.value
  const bottom = view.height * s - 14

  for (const row of findings.value) {
    const shared = row.preview?.anchor && pins.find((pin) => pin.anchor === row.preview.anchor)

    if (shared) {
      shared.others.push(row)
      continue
    }

    const box = view.boxes[row.preview?.anchor]
    const top = box && Math.max(view.top, box.y)
    const end = box && Math.min(view.bottom, box.y + box.height)

    if (!box || end <= top || box.x + box.width <= 0 || box.x >= view.width) {
      other.push(row)
      continue
    }

    const left = Math.max(0, box.x) * s
    const edge = Math.min(view.width, box.x + box.width) * s
    const beside = profile.beside.includes(row.preview.anchor)
    const pinWidth = 44
    const isRoomRight = edge + 4 + pinWidth <= view.width * s
    const isStraddling = !isRoomRight && (end - top) * s >= 36
    const x = isRoomRight ? edge + 4 : Math.max(pinWidth, edge - (isStraddling ? 8 : 0))
    const y = Math.min(bottom, Math.max(24, beside ? (top + end) * s / 2 + 11 : top * s + (isStraddling ? 11 : -3)))
    const offsets = [[0, 0], [0, -26], [pinWidth + 4, 0], [0, -52]]
    const point = offsets.map(([dx, dy]) => ({ x: x + (isRoomRight ? dx : -dx), y: y + dy })).find((point) =>
      point.y >= 24 && point.y <= view.height * s &&
      pins.every((pin) => Math.abs(pin.x - point.x) >= pinWidth + 4 || Math.abs(pin.y - point.y) >= 26)
    )

    if (!point) {
      other.push(row)
      continue
    }

    const style = { left: left + 'px', top: top * s + 'px', width: edge - left + 'px', height: (end - top) * s + 'px' }

    pins.push({ position: { left: point.x + 'px', top: point.y + 'px', translate: (isRoomRight ? '0' : '-100%') + ' -100%' }, ...point, row, style, anchor: row.preview.anchor, others: [] })
  }

  return { pins, other }
})
const holds = (pin, number) => pin.row.n === number || pin.others.some((row) => row.n === number)
const highlight = computed(() => markers.value.pins.find((pin) => holds(pin, current.value?.n)))
const priorityLabels = { 1: 'Wrong or risky', 2: 'Spec and polish', 3: 'Clean-up' }
const groups = computed(() => [1, 2, 3]
  .map((priority) => ({ priority, label: priorityLabels[priority], rows: findings.value.filter((row) => row.priority === priority) }))
  .filter((group) => group.rows.length))
const fitMode = computed({ get: () => fit.value ? 'fit' : 'actual', set: (value) => fit.value = value === 'fit' })
const fitOptions = computed(() => [{ label: fit.value && scale.value < 1 ? 'Fit ' + Math.round(scale.value * 100) + '%' : 'Fit', value: 'fit' }, { label: '100%', value: 'actual' }])
const frames = shallowRef([])
const shown = ref(null)
const send = (anchor) => frame.value?.contentWindow?.postMessage({
  simulator: profile.id, theme: theme.value, anchor, paused: Boolean(drag.value) || morphing.value,
  smooth: Boolean(anchor) && fit.value && scrollBehavior() === 'smooth',
}, '*')

const revealIn = (container, rect, margin = 8) => {
  const bounds = container.getBoundingClientRect()
  const offset = (start, end, low, high) => {
    if (end - start > high - low) return start - low - margin
    if (start <= low && end >= high) return 0
    if (start < low) return start - low - margin
    if (end > high) return end - high + margin

    return 0
  }

  const top = offset(rect.top, rect.bottom, bounds.top, bounds.bottom)
  const left = offset(rect.left, rect.right, bounds.left, bounds.right)

  if (top || left) container.scrollBy({ top, left, behavior: scrollBehavior() })
}

const revealInStage = (box) => {
  if (fit.value || !frame.value || box.anchor !== current.value?.preview?.anchor) return

  const bounds = frame.value.getBoundingClientRect()
  const left = bounds.left + box.x
  const top = bounds.top + box.y

  revealIn(stage.value, { left, top, right: left + box.width, bottom: top + box.height }, 36)
}

let observer
let timer
let noticeTimer
let hoverTimer
let pending
let pointer
let dragFrame
let nextLayout
let settleTimer
let isRevealing = false
let swapTimer

const load = async () => {
  error.value = ''

  try {
    const response = await fetch(simulatorPath(profile), { cache: 'no-store' })
    const html = await response.text()

    if (!response.ok || !html.startsWith('<!doctype html>') || !html.includes('__SCENARIO__')) throw new Error()

    template.value = html
    reset(current.value?.preview?.anchor)

    if (active.value) selectPin(active.value)
  } catch {
    error.value = 'The component preview is unavailable. Run bun simulator/build.js in ~/mockup to rebuild it.'
  }
}

const reset = (anchor) => {
  initialTheme.value = theme.value
  revision.value++
  ready.value = false
  frames.value = [
    ...frames.value.filter((item) => item.revision === shown.value),
    { revision: revision.value, srcdoc: template.value.replace('__SCENARIO__', state.value).replace('__THEME__', initialTheme.value) },
  ]
  notice.value = ''
  hideMarkers()
  isRevealing = Boolean(anchor)
  requests.value = []
  error.value = ''
  pending = anchor

  clearTimeout(timer)
  timer = setTimeout(() => {
    if (!ready.value) error.value = 'The preview did not start. Try reloading it.'
  }, 10000)
}

const settle = () => {
  clearTimeout(settleTimer)
  settleTimer = setTimeout(() => {
    layout.value = nextLayout
    nextLayout = null
  }, isRevealing ? 1500 : 300)
}

const swap = () => {
  clearTimeout(swapTimer)

  if (shown.value === revision.value) return

  shown.value = revision.value
  frames.value = frames.value.filter((item) => item.revision === revision.value)

  if (nextLayout) settle()
}

const showLayout = (value) => {
  if (drag.value) return
  if (shown.value !== revision.value) {
    nextLayout = value
    return
  }
  if (layout.value) {
    layout.value = value
    return
  }

  const isSettling = JSON.stringify(value.boxes) === JSON.stringify(nextLayout?.boxes)

  nextLayout = value

  if (!isSettling) settle()
}

const hideMarkers = () => {
  clearTimeout(settleTimer)
  nextLayout = null
  layout.value = null
}

const onMessage = ({ source, data }) => {
  if (!frame.value || source !== frame.value.contentWindow || data?.simulator !== profile.id) return

  if (data.type === 'ready') {
    ready.value = true
    clearTimeout(timer)
    clearTimeout(swapTimer)
    swapTimer = setTimeout(swap, 1500)
    send(pending)
    pending = null
  }
  if (data.type === 'error') {
    error.value = 'Preview failed to render. ' + data.value
    clearTimeout(timer)
  }
  if (data.type === 'checks') results.value = { ...data.value, revision: revision.value, scene: scene.value.label }
  if (data.type === 'reveal') {
    isRevealing = false
    nextLayout = null
    revealInStage(data.value)
  }
  if (data.type === 'settled' && ready.value) swap()
  if (data.type === 'layout') showLayout(data.value)
  if (data.type === 'request') {
    requests.value = [...requests.value.slice(-49), data.value]
    if (nextLayout) settle()
  }
  if (data.type === 'notice') {
    notice.value = data.value
    clearTimeout(noticeTimer)
    noticeTimer = setTimeout(() => notice.value = '', 4000)
  }
}

const selectState = (value) => {
  if (!scenarios.some((item) => item.value === value)) return

  state.value = value
  active.value = null
  hovered.value = null
  reset()
}

const applySize = (value, usePreset) => {
  fullWidth.value = value === 'full'
  width.value = fullWidth.value ? Math.max(280, Math.floor(room.value.width)) : clamp(value)
  widthInput.value = width.value

  if (usePreset && sizes[width.value]) height.value = sizes[width.value]
  else height.value = Math.max(200, Math.floor(room.value.height * Math.max(1, width.value / room.value.width)))

  if (!drag.value) nextTick(() => send())
}

const resize = (value, usePreset = false) => {
  if (!usePreset) return applySize(value)

  hideMarkers()

  if (!document.startViewTransition || scrollBehavior() !== 'smooth') return applySize(value, true)

  morphing.value = true

  const transition = document.startViewTransition(() => {
    applySize(value, true)

    return nextTick()
  })

  transition.finished.finally(() => {
    morphing.value = false
    send()
  })
}

const setWidth = () => {
  if (widthInput.value === width.value) return

  resize(widthInput.value || width.value, Boolean(sizes[widthInput.value]))
}

const beginDrag = (event) => {
  event.currentTarget.setPointerCapture(event.pointerId)
  drag.value = { x: event.clientX, width: width.value, shown: width.value * scale.value }
  send()
}
const move = (event) => {
  if (!drag.value) return

  pointer = event.clientX
  dragFrame ??= requestAnimationFrame(followPointer)
}
const followPointer = () => {
  dragFrame = null

  const { x, width: start, shown } = drag.value
  const distance = (pointer - x) * 2
  const isFilled = shown >= room.value.width - 1

  resize((distance > 0 && isFilled ? start : shown) + distance)
}
const endDrag = () => {
  if (dragFrame) {
    cancelAnimationFrame(dragFrame)
    followPointer()
  }

  hideMarkers()
  drag.value = null
  nextTick(() => send())
}

const revealRow = (number) => {
  const item = document.getElementById('live-finding-' + number)

  if (item) revealIn(item.parentElement, item.getBoundingClientRect())
}

const focusRow = (row, delayed = false) => {
  clearTimeout(hoverTimer)
  hovered.value = row.n

  const anchor = row.preview?.anchor
  const reveal = () => {
    if (hovered.value === row.n && layout.value?.boxes[anchor]) send(anchor)
  }

  if (delayed) hoverTimer = setTimeout(reveal, 160)
  else reveal()
}

const highlightPin = (number) => {
  hovered.value = number
  if (number) revealRow(number)
}

const choose = (row) => {
  clearTimeout(hoverTimer)

  if (active.value === row.n) {
    active.value = null
    hovered.value = null

    return
  }

  const preview = row.preview

  selectPin(row.n)
  hovered.value = null
  showPins.value = true

  if (!preview) return

  const isSameState = preview.state === state.value

  if (!fitsWidth(preview)) resize(isDesktop(preview.width) && room.value.width >= 1280 ? 'full' : preview.width, true)

  if (!isSameState) {
    state.value = preview.state
    reset(preview.anchor)
  } else if (ready.value) {
    isRevealing = Boolean(preview.anchor)
    nextTick(() => send(preview.anchor))
  } else {
    pending = preview.anchor
  }
}

const selectPin = (number) => {
  active.value = number
  tab.value = 'findings'
  nextTick(() => revealRow(number))
}

watch(theme, () => send())
watch(() => markers.value.pins.length, (count) => {
  if (!count) forgetMarkers(stage.value?.querySelector('.sim-frame'))
}, { flush: 'post' })
watch(() => props.theme, (value) => theme.value = value)
watch([state, width, height, theme, active, drag, fullWidth], () => {
  if (drag.value) return

  const url = new URL(location.href)

  url.searchParams.set('state', state.value)
  url.searchParams.set('theme', theme.value)

  if (fullWidth.value) url.searchParams.delete('width')
  else url.searchParams.set('width', width.value)

  url.searchParams.delete('height')

  const selected = findings.value[active.value - 1]?.preview

  if (matchesPreview(selected)) url.searchParams.set('finding', active.value)
  else url.searchParams.delete('finding')

  if (url.href !== location.href) history.replaceState(null, '', url)
})

onMounted(() => {
  window.addEventListener('message', onMessage)
  observer = new ResizeObserver(([entry]) => {
    room.value = entry.contentRect

    if (!sizes[preset.value]) resize(preset.value ?? width.value)
  })
  observer.observe(stage.value)
  load()
})

onUnmounted(() => {
  window.removeEventListener('message', onMessage)
  observer.disconnect()
  clearTimeout(timer)
  clearTimeout(noticeTimer)
  clearTimeout(hoverTimer)
  clearTimeout(swapTimer)
  clearTimeout(settleTimer)
  cancelAnimationFrame(dragFrame)
})
</script>

<template>
  <section id="live-preview" tabindex="-1" class="simulator" :aria-label="profile.title + ' simulator'">
    <div class="sim-tools">
      <Button variant="ghost" icon="lucide-arrow-left" aria-label="Back to audits" @click="emit('back')" />
      <h2 class="text-md-medium text-ink-gray-9">{{ audit?.title || profile.title }}</h2>
      <span class="sim-divider" />
      <div class="sim-state">
        <Select :model-value="state" :options="scenarios.map(({ label, value }) => ({ label, value }))" aria-label="Simulated state" size="md" @update:model-value="selectState" />
      </div>
      <Button icon="lucide-rotate-ccw" variant="ghost" aria-label="Restart state" title="Restart state" @click="reset()" />
      <div class="sim-dimensions">
        <LiveChecklist v-if="!error" :results="results" :measuring="measuring" :findings="audit ? findings : []" @pick="choose" />
        <Select :model-value="preset" :options="dimensions" placeholder="Custom" aria-label="Viewport preset" size="md" @update:model-value="resize($event, true)" />
        <label class="sim-width">
          <span class="lucide-move-horizontal size-4" />
          <input v-model.number="widthInput" type="number" min="280" max="2560" aria-label="Width in pixels" @blur="setWidth" @keydown.enter="$event.target.blur()" @keydown.esc="widthInput = width" />
          <span class="text-sm">px</span>
        </label>
        <TabButtons v-model="fitMode" :options="fitOptions" aria-label="Preview scale" />
      </div>
      <Button :icon-left="theme === 'light' ? 'lucide-sun' : 'lucide-moon'" variant="ghost" label="Preview" :aria-label="'Preview theme: ' + theme" :title="'Preview in ' + (theme === 'light' ? 'dark' : 'light') + ' mode'" @click="theme = theme === 'light' ? 'dark' : 'light'" />
      <Button icon="lucide-map-pin" :variant="showPins ? 'subtle' : 'ghost'" :aria-pressed="showPins" aria-label="Show markers" title="Show markers" @click="showPins = !showPins" />
    </div>
    <div class="sim-body">
      <div class="sim-canvas">
        <div ref="stage" class="sim-stage" :class="{ dragging: drag }">
          <div v-if="error" class="sim-error text-p-base" role="alert">
            <p>{{ error }}</p>
            <Button label="Reload" @click="load" />
            <Button v-if="audit" label="Audit report" variant="outline" @click="emit('report')" />
          </div>
          <div v-else class="sim-position">
            <div class="sim-frame" :style="{ width: width * scale + 'px', height: height * scale + 'px' }">
              <div class="sim-viewport">
                <iframe
                  v-for="item in frames"
                  :key="item.revision"
                  :ref="(element) => element && item.revision === revision && (frame = element)"
                  :class="{ 'sim-pending': item.revision !== shown }"
                  :inert="item.revision !== revision"
                  :title="'Simulated ' + profile.title + ' page'"
                  sandbox="allow-scripts"
                  referrerpolicy="no-referrer"
                  :style="frameStyle"
                  :srcdoc="item.srcdoc"
                />
              </div>
              <div v-if="!ready && shown === null" class="sim-loading text-sm text-ink-gray-6">Loading preview…</div>
              <div v-if="highlight" class="sim-highlight" :style="highlight.style" />
              <AuditMarker
                v-for="pin in markers.pins"
                :key="pin.row.n"
                :number="pin.row.n"
                :finding="pin.row"
                :context="contextFor(pin.row)"
                :position="pin.position"
                :selected="holds(pin, current?.n)"
                :others="pin.others"
                @highlight="highlightPin"
                @select="choose(pin.row)"
                @pick="choose"
              />
              <div class="sim-grip" tabindex="0" role="slider" aria-label="Resize viewport" aria-valuemin="280" :aria-valuemax="Math.max(2560, width)" :aria-valuenow="width" :aria-valuetext="width + ' pixels'" title="Drag to resize or use arrow keys" @pointerdown.prevent="beginDrag" @pointermove="move" @lostpointercapture="endDrag" @keydown.left.prevent="resize(width - ($event.shiftKey ? 10 : 1))" @keydown.right.prevent="resize(width + ($event.shiftKey ? 10 : 1))" @keydown.home.prevent="resize(280)" @keydown.end.prevent="resize(2560)"><span class="lucide-grip-vertical size-3.5" aria-hidden="true" /></div>
            </div>
          </div>
          <span v-if="notice" class="sim-notice text-p-sm" role="status">{{ notice }}</span>
        </div>
        <div v-if="markers.other.length" class="sim-other">
          <span class="text-sm text-ink-gray-6">Outside this view · {{ markers.other.length }}</span>
          <AuditMarker
            v-for="row in markers.other"
            :key="row.n"
            :number="row.n"
            :finding="row"
            :context="contextFor(row)"
            @highlight="highlightPin"
            @select="choose(row)"
          />
        </div>
      </div>
      <aside class="sim-inspector">
        <div class="sim-info">
          <div class="flex items-center gap-2 text-sm-medium text-ink-gray-8"><span class="lucide-flask-conical size-4" />Simulated data</div>
          <p class="mt-2 text-p-sm text-ink-gray-7">{{ scene.description }}</p>
          <p class="mt-1 text-p-sm text-ink-gray-6">Local only. No account changes.</p>
          <Button v-if="audit" class="mt-2" label="Report" variant="outline" icon-left="lucide-file-text" @click="emit('report')" />
        </div>
        <TabButtons v-model="tab" class="mx-4 my-3" :options="[{ label: 'Findings · ' + findings.length, value: 'findings' }, { label: 'Requests · ' + requests.length, value: 'requests' }]" />
        <div v-if="tab === 'findings'" v-reveal class="sim-list">
          <p v-if="!audit" class="px-2 pb-3 text-p-xs text-ink-gray-6">Example findings. Choose one to replay its state.</p>
          <template v-for="group in groups" :key="group.priority">
          <p class="sim-group text-sm-medium text-ink-gray-8"><span class="audit-dot" :class="'tone-' + group.priority" />{{ group.label }}<span class="text-sm tabular-nums text-ink-gray-6">{{ group.rows.length }}</span></p>

          <button v-for="row in group.rows" :id="'live-finding-' + row.n" :key="row.n" class="sim-finding" :class="{ chosen: active === row.n }" :aria-expanded="active === row.n" @click="choose(row)" @pointerenter="focusRow(row, true)" @pointerleave="hovered = null" @focus="focusRow(row)" @blur="hovered = null">
            <span class="audit-number" :class="'tone-' + row.priority">{{ row.n }}</span>
            <span class="min-w-0">
              <span class="sim-title block" :class="active === row.n ? 'text-p-base-medium text-ink-gray-9' : 'text-p-base text-ink-gray-8'">{{ row.title }}</span>
              <span class="mt-1 flex flex-wrap items-center gap-1.5">
                <FindingBadges :finding="row" />
                <span class="text-xs text-ink-gray-6">{{ row.preview ? row.preview.width + 'px' : 'Report only' }}</span>
              </span>
              <span v-if="active === row.n && row.preview" class="mt-2 block text-xs text-ink-gray-6">{{ scenarios.find(item => item.value === row.preview.state)?.label }}<template v-if="audit && !row.guided"> · Recorded in {{ row.preview.theme }} mode</template></span>
              <FindingDetails v-if="active === row.n" v-reveal :finding="row" class="mt-3" />
            </span>
          </button>
          </template>
        </div>
        <div v-else v-reveal class="sim-list px-4">
          <div v-for="(request, index) in requests" :key="index" class="flex justify-between gap-2 border-b border-outline-gray-1 py-3 text-sm">
            <span>{{ request.name }}</span>
            <span class="tabular-nums" :class="request.status === 200 ? 'text-ink-green-7' : 'text-ink-red-7'">{{ request.status }}</span>
          </div>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.simulator { display: flex; flex-direction: column; height: calc(100dvh - 80px); min-height: 480px; overflow: hidden; overflow-anchor: none; border: 1px solid var(--outline-gray-2); border-radius: 12px; }
.sim-tools, .sim-dimensions, .sim-width { display: flex; align-items: center; gap: 8px; }
.sim-tools { padding: 10px 12px; flex-wrap: wrap; border-bottom: 1px solid var(--outline-gray-2); }
.sim-tools h2 { margin-right: 6px; }
.sim-divider { height: 20px; border-left: 1px solid var(--outline-gray-2); }
.sim-state { width: 232px; }
.sim-state :deep([role=combobox]) { width: 100%; }
.sim-dimensions { margin-left: auto; }
.sim-width { height: 32px; padding: 0 9px; gap: 4px; border-radius: 6px; color: var(--ink-gray-6); background: var(--surface-gray-2); font-size: 13px; }
.sim-width:focus-within { box-shadow: 0 0 0 1px var(--outline-gray-5); }
.sim-width input { border: 0; width: 53px; background: transparent; outline: none; padding: 0; font-weight: 500; color: var(--ink-gray-9); font-variant-numeric: tabular-nums; text-align: right; font-size: 14px; box-shadow: none; }
.sim-body { display: grid; grid-template-columns: minmax(0, 1fr) clamp(312px, 22vw, 380px); min-height: 0; flex: 1; }
.sim-canvas { display: flex; flex-direction: column; min-height: 0; min-width: 0; }
.sim-other { display: flex; align-items: center; gap: 16px; padding: 12px 18px; overflow-x: auto; border-top: 1px solid var(--outline-gray-2); flex: none; }
.sim-other span { white-space: nowrap; }
.sim-stage { flex: 1; min-height: 0; position: relative; min-width: 0; overflow: auto; background: repeating-linear-gradient(-45deg, var(--outline-gray-2) 0 1px, transparent 1px 8px) var(--surface-base); }
.sim-position { display: flex; width: max-content; min-width: 100%; min-height: 100%; }
.sim-frame { position: relative; flex: none; margin: auto; background: var(--surface-base); box-shadow: 0 0 0 1px var(--outline-gray-2), 0 2px 5px var(--outline-gray-2); }
.sim-viewport { position: absolute; inset: 0; overflow: clip; }
.sim-frame iframe { position: absolute; top: 0; left: 0; border: 0; transform-origin: top left; }
.sim-frame iframe.sim-pending { visibility: hidden; }
.sim-highlight { position: absolute; outline: 2px solid var(--outline-blue-5); outline-offset: 2px; border-radius: 4px; pointer-events: none; }
.sim-grip { position: absolute; top: calc(50% - 22px); right: 2px; width: 18px; height: 44px; display: grid; place-items: center; border: 1px solid var(--outline-gray-4); border-radius: 6px; color: var(--ink-gray-9); background: var(--surface-elevation-3); box-shadow: 0 2px 6px rgb(0 0 0 / .25); opacity: 0; transition: opacity 150ms; cursor: ew-resize; touch-action: none; }
.sim-frame:hover .sim-grip, .sim-grip:focus-visible, .dragging .sim-grip { opacity: 1; }
@media (hover: none) { .sim-grip { opacity: 1; } }
.dragging { user-select: none; cursor: ew-resize; }
.dragging iframe { pointer-events: none; will-change: transform; }
.dragging .sim-frame { will-change: transform; }
.dragging .sim-pin, .dragging .sim-highlight { opacity: 0; transition: opacity 120ms ease-out; }
.sim-inspector { display: flex; min-height: 0; flex-direction: column; border-left: 1px solid var(--outline-gray-2); }
.sim-info { padding: 16px; border-bottom: 1px solid var(--outline-gray-1); }
.sim-list { overflow-y: auto; padding: 0 8px 40px; }
.sim-finding { display: flex; align-items: flex-start; gap: 10px; width: 100%; padding: 10px 8px; text-align: left; border-radius: 8px; }
@media (hover: hover) { .sim-finding:hover .sim-title { color: var(--ink-gray-9); } }
.sim-finding.chosen { background: var(--surface-gray-1); }
.sim-finding .audit-number { flex: none; width: 20px; height: 20px; }
.sim-group { display: flex; align-items: center; gap: 8px; padding: 16px 8px 6px; }
.sim-group:first-child { padding-top: 4px; }
.sim-loading, .sim-error { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 12px; padding: 20px; }
.sim-notice { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); padding: 8px 14px; color: var(--ink-base); background: var(--surface-gray-9); border-radius: 8px; }
@media (max-width: 1080px) {
  .simulator { height: auto; min-height: 0; }
  .sim-body { grid-template-columns: minmax(0, 1fr); }
  .sim-canvas { height: 68dvh; min-height: 360px; }
  .sim-inspector { border-top: 1px solid var(--outline-gray-2); border-left: 0; }
  .sim-list { max-height: 400px; }
}
@media (max-width: 760px) {
  .sim-tools { gap: 5px; padding: 8px; }
  .sim-tools h2 { flex: 1; }
  .sim-divider { display: none; }
  .sim-state { order: 2; width: 100%; }
  .sim-dimensions { order: 3; margin: 0; width: 100%; gap: 4px; flex-wrap: wrap; }
  .sim-width { padding: 0 6px; }
  .sim-width input { width: 48px; appearance: textfield; }
  .sim-width input::-webkit-inner-spin-button { appearance: none; }
  .sim-other { gap: 12px; }
  .sim-canvas { height: 62dvh; }
}
</style>
