import { prepare, scroller as findScroller, targets } from 'simulated/page'
import { measurePage } from '../audit-page.js'
import { designChecklist } from '../audit-rules.js'
import { channel, notify } from './channel'

export const inspect = () => {
  let frame
  let pending
  let prepared = false
  let checkTimer
  let paused = false

  const measure = async () => {
    const theme = document.documentElement.dataset.theme
    const width = innerWidth

    try {
      const view = await measurePage()
      const checks = designChecklist({ ...view, width, theme, name: theme + '-' + width })

      notify('checks', { theme, width, checks })
    } catch {
      notify('checks', { theme, width, checks: null })
    }
  }

  const render = () => {
    frame = null

    if (!prepared) prepared = prepare()

    const boxes = {}
    const scroller = findScroller()
    const viewport = scroller?.getBoundingClientRect()
    const top = viewport?.top ?? 0
    const bottom = viewport?.bottom ?? innerHeight

    for (const [key, node] of Object.entries(targets())) {
      if (!node) continue

      const { x, y, width, height } = node.getBoundingClientRect()

      if (width && height) boxes[key] = { x, y, width, height }

      if (key === pending?.anchor && width && height) {
        const { behavior } = pending
        const outside = (y < top || y + height > bottom) && !(y <= top && y + height >= bottom)

        pending = null

        if (scroller && (outside || x < viewport.left || x + width > viewport.right)) {
          scroller.scrollBy({
            top: outside ? y + height / 2 - (top + bottom) / 2 : 0,
            left: x < viewport.left ? x - viewport.left : Math.max(0, x + width - viewport.right),
            behavior,
          })
          schedule()
        }

        const rect = node.getBoundingClientRect()

        notify('reveal', { anchor: key, x: rect.x, y: rect.y, width, height })
      }
    }

    notify('layout', { boxes, top, bottom, width: innerWidth, height: innerHeight })
  }
  const schedule = () => {
    if (paused) return

    if (!frame) frame = requestAnimationFrame(render)

    clearTimeout(checkTimer)
    checkTimer = setTimeout(measure, 300)
  }

  addEventListener('message', (event) => {
    if (event.source !== parent || event.data?.simulator !== channel) return

    const { theme, anchor } = event.data

    paused = Boolean(event.data.paused)

    if (paused) clearTimeout(checkTimer)

    if (['light', 'dark'].includes(theme)) document.documentElement.dataset.theme = theme
    if (anchor) pending = { anchor, behavior: event.data.smooth ? 'smooth' : 'instant' }

    schedule()
  })
  addEventListener('resize', schedule)
  addEventListener('scroll', schedule, true)
  new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  new ResizeObserver(schedule).observe(document.body)
  document.fonts.ready.then(schedule)
  schedule()
}
