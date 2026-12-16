export const unlockScroll = () => {
  const scrollers = [...document.querySelectorAll('*')].filter((element) => {
    const style = getComputedStyle(element)

    return /(auto|scroll)/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 20
  })

  for (const scroller of scrollers) {
    const top = scroller.getBoundingClientRect().top - scroller.scrollTop
    const paints = (child) => {
      const style = getComputedStyle(child)

      return [...child.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim()) || child.matches('img, svg, button, input, select, textarea') || Number.parseFloat(style.borderBottomWidth) > 0 || style.backgroundColor !== 'rgba(0, 0, 0, 0)'
    }
    const contentBottom = [...scroller.querySelectorAll('*')].reduce((bottom, child) => {
      const rect = child.getBoundingClientRect()

      return rect.height && paints(child) ? Math.max(bottom, rect.bottom - top) : bottom
    }, 0)

    scroller.setAttribute('data-audit-scroller', Math.round(scroller.scrollHeight - contentBottom))

    for (let element = scroller; element && element !== document.documentElement; element = element.parentElement) {
      element.style.setProperty('height', 'auto', 'important')
      element.style.setProperty('max-height', 'none', 'important')
      element.style.setProperty('overflow', 'visible', 'important')

      if (getComputedStyle(element.parentElement).flexDirection.startsWith('column')) element.style.setProperty('flex', 'none', 'important')
      if (getComputedStyle(element).position === 'fixed') {
        element.style.setProperty('position', 'absolute', 'important')
        element.style.setProperty('bottom', 'auto', 'important')
      }
    }
  }

  return scrollers.length
}

export const markVariants = () =>
  [...document.querySelectorAll('figure')]
    .filter((figure) => figure.querySelector(':scope > figcaption'))
    .map((figure, index) => {
      figure.setAttribute('data-audit-variant', index)

      return figure.querySelector(':scope > figcaption').innerText.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 2).join(' ')
    })

export const measurePage = (scope = null) => {
  const root = scope ? document.querySelector(scope) : document.body
  const inScope = (element) => !scope || !element.closest('figcaption')
  const everything = () => [...root.querySelectorAll('*')].filter(inScope)

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })

  canvas.width = 1
  canvas.height = 1

  const parseColor = (value) => {
    context.clearRect(0, 0, 1, 1)
    context.fillStyle = '#000'
    context.fillStyle = value
    context.fillRect(0, 0, 1, 1)

    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data

    return [red, green, blue, alpha / 255]
  }

  const blend = (top, bottom) => {
    const alpha = top[3]

    return [0, 1, 2].map((index) => top[index] * alpha + bottom[index] * (1 - alpha)).concat(1)
  }

  const rootBackground = () => {
    for (const element of [document.documentElement, document.body]) {
      const color = parseColor(getComputedStyle(element).backgroundColor)

      if (color[3] > 0) return blend(color, [255, 255, 255, 1])
    }

    return [255, 255, 255, 1]
  }

  const canvasColor = rootBackground()

  const backgroundOf = (element) => {
    const layers = []

    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      const color = parseColor(getComputedStyle(node).backgroundColor)

      if (color[3] > 0) layers.push(color)
      if (color[3] >= 1) break
    }

    return layers.reverse().reduce((bottom, top) => blend(top, bottom), canvasColor)
  }

  const isVisible = (element) => {
    const rect = element.getBoundingClientRect()

    if (!rect.width || !rect.height) return false

    let opacity = 1

    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      const style = getComputedStyle(node)

      if (style.visibility === 'hidden' || style.display === 'none') return false

      opacity *= Number(style.opacity)
    }

    return opacity > 0.1
  }

  const box = (element) => {
    const rect = element.getBoundingClientRect()

    const tenth = (value) => Math.round(value * 10) / 10

    return { x: tenth(rect.left + scrollX), y: tenth(rect.top + scrollY), width: tenth(rect.width), height: tenth(rect.height) }
  }

  const label = (element) => (element.innerText || element.getAttribute('aria-label') || element.getAttribute('placeholder') || element.tagName.toLowerCase()).trim().replace(/\s+/g, ' ').slice(0, 60)

  const directText = (element) =>
    [...element.childNodes]
      .filter((node) => node.nodeType === 3 && node.textContent.trim())
      .map((node) => node.textContent.trim())
      .join(' ')
      .replace(/\s+/g, ' ')

  const lineCount = (element) => {
    const tops = new Set()

    for (const node of element.childNodes) {
      if (node.nodeType !== 3 || !node.textContent.trim()) continue

      const range = document.createRange()

      range.selectNodeContents(node)

      for (const rect of range.getClientRects()) if (rect.width > 1) tops.add(Math.round(rect.top))
    }

    return tops.size
  }

  const firstTextLeft = (element) => {
    const node = [...element.childNodes].find((child) => child.nodeType === 3 && child.textContent.trim())
    const range = document.createRange()

    range.selectNodeContents(node)

    return Math.round(((range.getClientRects()[0]?.left ?? 0) + scrollX) * 2) / 2
  }

  const texts = []

  for (const element of everything()) {
    const text = directText(element)

    if (!text || !isVisible(element) || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(element.tagName)) continue

    const style = getComputedStyle(element)
    const fontSize = Number.parseFloat(style.fontSize)
    const lineHeight = style.lineHeight === 'normal' ? fontSize * 1.2 : Number.parseFloat(style.lineHeight)

    texts.push({
      text: text.slice(0, 80),
      color: blend(parseColor(style.color), backgroundOf(element)),
      background: backgroundOf(element),
      fontSize,
      fontWeight: Number(style.fontWeight),
      leading: Math.round((lineHeight / fontSize) * 100) / 100,
      lines: lineCount(element),
      tabular: style.fontVariantNumeric.includes('tabular-nums'),
      disabled: Boolean(element.closest(':disabled, [aria-disabled="true"]')),
      left: firstTextLeft(element),
      classes: String(element.className).slice(0, 160),
      box: box(element),
    })
  }

  const controlSelector = 'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="checkbox"], [role="switch"], [role="menuitem"]'

  const controls = [...root.querySelectorAll(controlSelector)]
    .filter(inScope)
    .filter((element) => isVisible(element) && !element.parentElement.closest(controlSelector))
    .map((element) => ({ label: label(element), tag: element.tagName.toLowerCase(), disabled: element.matches(':disabled, [aria-disabled="true"]'), box: box(element) }))

  const clipped = everything()
    .filter((element) => {
      const style = getComputedStyle(element)

      return directText(element) && /(hidden|clip)/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1 && isVisible(element)
    })
    .map((element) => ({ label: label(element), box: box(element) }))

  const hasEdge = (style) => ['Top', 'Right', 'Bottom', 'Left'].filter((side) => Number.parseFloat(style[`border${side}Width`]) >= 1 && parseColor(style[`border${side}Color`])[3] > 0).length >= 3

  const boxes = everything()
    .filter((element) => {
      if (element.matches(controlSelector) || !isVisible(element)) return false

      const style = getComputedStyle(element)
      const rect = element.getBoundingClientRect()
      const filled = parseColor(style.backgroundColor)[3] > 0 && backgroundOf(element).join() !== backgroundOf(element.parentElement).join()

      return rect.width >= 120 && rect.height >= 40 && Number.parseFloat(style.borderTopLeftRadius) >= 4 && (hasEdge(style) || filled)
    })
    .map((element, index, all) => {
      const style = getComputedStyle(element)

      return { label: label(element).slice(0, 40), nested: all.some((other) => other !== element && other.contains(element)), padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(Number.parseFloat), box: box(element) }
    })

  const scrollEnds = [...document.querySelectorAll('[data-audit-scroller]')].map((element) => Number(element.getAttribute('data-audit-scroller')))

  const dashed = everything()
    .filter((element) => isVisible(element) && element.getBoundingClientRect().width >= 16 && ['Top', 'Right', 'Bottom', 'Left'].some((side) => /dashed|dotted/.test(getComputedStyle(element)[`border${side}Style`])))
    .map((element) => ({ label: label(element).slice(0, 40), box: box(element) }))

  const rootBox = box(root)

  return {
    origin: scope ? { x: rootBox.x, y: rootBox.y } : { x: 0, y: 0 },
    viewport: { width: innerWidth, height: innerHeight },
    scrollEnds,
    dashed,
    page: scope ? { width: rootBox.width, height: rootBox.height } : { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
    texts,
    controls,
    clipped,
    boxes,
  }
}
