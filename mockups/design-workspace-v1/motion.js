const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const running = new Set()
const pending = new WeakMap()
const easing = 'cubic-bezier(.23, 1, .32, 1)'

const stop = (element) => {
  const animation = pending.get(element)

  if (!animation) return

  animation.cancel()
  running.delete(animation)
  pending.delete(element)
}

const isKeyboardDriven = () => document.activeElement?.matches(':focus-visible')

const play = (element, transform, duration, delay, curve) => {
  if (!element.animate || reduced.matches) return

  stop(element)

  const animation = element.animate([
    { opacity: 0, transform },
    { opacity: 1, transform: 'none' },
  ], { duration, delay, easing: curve, fill: 'backwards' })

  pending.set(element, animation)
  running.add(animation)
  animation.onfinish = animation.oncancel = () => {
    running.delete(animation)
    if (pending.get(element) === animation) pending.delete(element)
  }
}

const reveal = (element, transform, duration, delay = 0) => {
  if (!isKeyboardDriven()) play(element, transform, duration, delay, easing)
}

const onMotionChange = () => {
  if (reduced.matches) for (const animation of running) animation.cancel()
}

reduced.addEventListener('change', onMotionChange)
if (import.meta.hot) import.meta.hot.dispose(() => reduced.removeEventListener('change', onMotionChange))

export const vReveal = {
  mounted: (el) => reveal(el, 'translateY(4px)', 180),
  beforeUnmount: stop,
}

export const vVerdict = {
  updated: (el, { value, oldValue }) => {
    if (value !== oldValue) reveal(el, 'scale(.94)', 160)
  },
  beforeUnmount: stop,
}

export const vGallery = {
  mounted: (el) => {
    for (const [index, item] of [...el.children].slice(0, 9).entries()) {
      reveal(item, 'translateY(6px)', 200, Math.floor(index / 3) * 35)
    }
  },
  beforeUnmount: (el) => [...el.children].forEach(stop),
}

const seen = new WeakMap()
const sweep = 260

export const enterMarker = (el, number) => {
  const container = el?.closest('.sim-frame, .audit-shot')

  if (!container) return
  if (!seen.has(container)) seen.set(container, new Set())

  const markers = seen.get(container)

  if (markers.has(number)) return

  markers.add(number)

  const progress = (el.offsetLeft / container.clientWidth + el.offsetTop / container.clientHeight) / 2

  play(el, 'scale(.5)', 460, Math.round(Math.min(1, Math.max(0, progress)) * sweep), 'cubic-bezier(.16, 1, .3, 1)')
}

export const forgetMarkers = (container) => seen.delete(container)

export const scrollBehavior = () => reduced.matches || isKeyboardDriven() ? 'instant' : 'smooth'

export const scrollToSection = (element, block = 'start') => {
  element?.scrollIntoView({ block, behavior: scrollBehavior() })
}
