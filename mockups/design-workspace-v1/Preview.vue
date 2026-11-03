<template>
  <div ref="host" class="design-cover" :class="{ ready }" aria-hidden="true" inert>
    <img v-if="visible && round.built && source === 'image'" :key="thumbnailSrc" :src="thumbnailSrc" alt="" class="cover-image" :class="{ 'fade-in': ready }" loading="lazy" decoding="async" @load="ready = true" @error="source = 'live'" />
    <iframe v-if="visible && round.built && source === 'live'" :key="round.slug" ref="frame" :src="previewUrl(round)"
      :title="`${round.title} cover`" tabindex="-1" :class="{ 'fade-in': ready }" @load="prepare" />
    <div v-if="!ready" class="cover-loading" :class="{ 'animate-pulse': round.built }"><span class="lucide-image size-5" /><span>{{ round.built ? 'Loading preview' : 'Preview not built' }}</span></div>
  </div>
</template>
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { domToBlob } from 'modern-screenshot'
import { previewConfig, previewUrl } from './data'
const props = defineProps({ round: { type: Object, required: true }, theme: { type: String, default: 'dark' } })
const host = ref(null), frame = ref(null), visible = ref(false), ready = ref(false), source = ref('image'), stamp = ref(0)
const thumbnailSrc = computed(() => `/mockups/${encodeURIComponent(props.round.slug)}/thumbnail-${props.theme}.webp?v=${stamp.value}`)
const config = () => previewConfig[props.round.project] || { width: 1456, height: 800 }
let observer, resizer
function syncTheme() {
  const doc = frame.value?.contentDocument
  if (!doc) return
  doc.documentElement.setAttribute('data-theme', props.theme)
  doc.documentElement.style.colorScheme = props.theme
  doc.body.style.background = 'var(--surface-gray-1)'
}
function fit() {
  const size = config()
  if (!frame.value || !host.value) return
  const scale = Math.min(host.value.clientWidth / size.width, host.value.clientHeight / size.height)
  Object.assign(frame.value.style, { width: `${size.width}px`, height: `${size.height}px`, transform: `scale(${scale})`, left: `${(host.value.clientWidth - size.width * scale) / 2}px`, top: `${(host.value.clientHeight - size.height * scale) / 2}px` })
}
function isolate(doc, target, size) {
  for (const child of doc.body.children) child.style.visibility = 'hidden'
  Object.assign(doc.body.style, { margin: '0', padding: '0', overflow: 'hidden' })
  Object.assign(target.style, { position: 'fixed', visibility: 'visible', inset: '0 auto auto 0', margin: '0', width: `${size.width}px`, maxWidth: 'none', height: `${size.height}px`, border: '0', borderRadius: '0', transform: 'none' })
}
const nextPaint = view => new Promise(resolve => view.requestAnimationFrame(() => view.requestAnimationFrame(resolve)))

const capture = async () => {
  const doc = frame.value?.contentDocument
  const size = config()

  if (!doc || !host.value) return

  await doc.fonts?.ready
  await nextPaint(frame.value.contentWindow)

  const target = (size.selector && doc.querySelector(size.selector)) || doc.body
  const scale = Math.min(1, (host.value.clientWidth * devicePixelRatio) / size.width)
  const blob = await domToBlob(target, { width: size.width, height: size.height, scale, type: 'image/webp', quality: 0.85, backgroundColor: getComputedStyle(doc.body).backgroundColor })
  const response = await fetch(`/mockups/api/thumbnails/${encodeURIComponent(props.round.slug)}/${props.theme}`, { method: 'POST', body: blob })

  if (!response.ok) return

  stamp.value = Date.now()
  source.value = 'image'
}

function prepare() {
  try {
    const doc = frame.value.contentDocument
    const size = config()
    const target = size.selector && doc.querySelector(size.selector)
    if (target) isolate(doc, target, size)
    if (target && props.round.project === 'workflow-blocks') Object.assign(target.style, { alignItems: 'center', justifyContent: 'center', flexWrap: 'nowrap' })
    doc.head.insertAdjacentHTML('beforeend', '<style>*, *::before, *::after { animation-play-state: paused !important; transition: none !important; }</style>')
    syncTheme()
    fit()
    ready.value = true
    capture().catch(error => console.error('Could not save design cover', error))
  } catch (error) { console.error('Could not prepare design cover', error) }
}
watch(() => props.theme, () => {
  ready.value = false
  source.value = 'image'
})
onMounted(() => {
  observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return

    visible.value = true
    observer.disconnect()
  }, { rootMargin: '0px' })
  observer.observe(host.value)
  resizer = new ResizeObserver(fit)
  resizer.observe(host.value)
})
onUnmounted(() => { observer?.disconnect(); resizer?.disconnect() })
</script>
