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

      const lines = figure.querySelector(':scope > figcaption').innerText.split('\n').map((line) => line.trim()).filter(Boolean)

      return lines.slice(0, /^v?\d+$/i.test(lines[0]) ? 2 : 1).join(' ')
    })

export const measureAccessibility = (scope) => {
  const root = scope ? document.querySelector(scope) : document.body
  const caption = scope ? root.querySelector(':scope > figcaption') : null
  const origin = scope ? root.getBoundingClientRect() : { x: -scrollX, y: -scrollY }
  const visible = (element) => element && !caption?.contains(element) && !element.closest('[inert], [aria-hidden="true"]') && element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
  const describe = (element) => {
    const rect = element.getBoundingClientRect()
    const icon = element.querySelector('[class*="lucide-"]')?.getAttribute('class')?.match(/lucide-[\w-]+/)?.[0]
    const hint = element.getAttribute('placeholder') || icon || element.id || element.localName

    return {
      label: `${hint} at ${Math.round(rect.x - origin.x)},${Math.round(rect.y - origin.y)}`,
      box: { x: rect.x + scrollX, y: rect.y + scrollY, width: rect.width, height: rect.height },
    }
  }
  const elements = (selector) => [...root.querySelectorAll(selector)].filter(visible).map(describe)
  const headings = [...root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')]
    .filter((node) => visible(node) && !node.matches('[role="none"], [role="presentation"]'))
  const outline = scope ? null : {
    levels: headings.map((node) => Number(node.getAttribute('aria-level') || node.localName[1]) || 2),
    main: [...root.querySelectorAll('main, [role="main"]')].some(visible),
  }
  const reversedDescriptions = []

  for (const list of root.querySelectorAll('dl')) {
    const groups = list.querySelectorAll(':scope > div')

    for (const group of groups.length ? groups : [list]) {
      const entries = [...group.querySelectorAll('dt, dd')].filter((node) => node.closest('dl') === list && visible(node))
      const term = entries.find((node) => node.localName === 'dt')

      if (!term || entries[0].localName !== 'dd') continue

      reversedDescriptions.push({ label: term.innerText.trim().slice(0, 60), box: describe(term).box })
    }
  }

  const loops = root.getAnimations({ subtree: true }).filter((animation) =>
    animation.playState === 'running' && animation.effect?.getTiming().iterations === Infinity && visible(animation.effect.target),
  )

  return {
    outline,
    reversedDescriptions,
    unnamed: elements('[data-audit-unnamed]'),
    missingAlt: elements('img:not([alt], [aria-label], [aria-labelledby], [role="presentation"], [role="none"])'),
    looping: loops.map((animation) => describe(animation.effect.target)),
  }
}

export const measurePage = async ({ scope = null, viewportOnly = false } = {}) => {
  const root = scope ? document.querySelector(scope) : document.body
  const caption = scope ? root.querySelector(':scope > figcaption') : null
  const inScope = (element) => !caption?.contains(element)
  const elements = [...root.querySelectorAll('*')].filter(inScope)
  const styles = new WeakMap()
  const styleOf = (element) => {
    if (!styles.has(element)) styles.set(element, getComputedStyle(element))

    return styles.get(element)
  }

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  const colors = new Map()

  canvas.width = 1
  canvas.height = 1

  const parseColor = (value) => {
    if (colors.has(value)) return colors.get(value)

    context.clearRect(0, 0, 1, 1)
    context.fillStyle = '#000'
    context.fillStyle = value
    context.fillRect(0, 0, 1, 1)

    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data

    colors.set(value, [red, green, blue, alpha / 255])

    return colors.get(value)
  }

  const blend = (top, bottom) => {
    const alpha = top[3]

    return [0, 1, 2].map((index) => top[index] * alpha + bottom[index] * (1 - alpha)).concat(1)
  }

  const rootBackground = () => {
    for (const element of [document.documentElement, document.body]) {
      const color = parseColor(styleOf(element).backgroundColor)

      if (color[3] > 0) return blend(color, [255, 255, 255, 1])
    }

    return [255, 255, 255, 1]
  }

  const canvasColor = rootBackground()

  const backgroundOf = (element) => {
    const layers = []

    for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
      const color = parseColor(styleOf(node).backgroundColor)

      if (color[3] > 0) layers.push(color)
      if (color[3] >= 1) break
    }

    return layers.reverse().reduce((bottom, top) => blend(top, bottom), canvasColor)
  }

  const opacities = new WeakMap()
  const opacityOf = (element) => {
    if (!element) return 1
    if (!opacities.has(element)) opacities.set(element, Number(styleOf(element).opacity) * opacityOf(element.parentElement))

    return opacities.get(element)
  }

  const isVisible = (element) => {
    const rect = element.getBoundingClientRect()

    return rect.width > 0 && rect.height > 0 && styleOf(element).visibility === 'visible' && opacityOf(element) > 0.1
  }

  const box = (element) => {
    const rect = element.getBoundingClientRect()

    const tenth = (value) => Math.round(value * 10) / 10

    return { x: tenth(rect.left + scrollX), y: tenth(rect.top + scrollY), width: tenth(rect.width), height: tenth(rect.height) }
  }

  const short = (value) => value.trim().replace(/\s+/g, ' ').slice(0, 80)
  const clip = (value, size) => value.length > size ? value.slice(0, size - 1).trimEnd() + '…' : value
  const references = (element, attr) => (element.getAttribute(attr) || '').split(/\s+/).filter(Boolean)
  const referencedName = (element) => references(element, 'aria-labelledby').map((id) => document.getElementById(id)?.textContent).join(' ').trim()
  const fieldName = (element) => referencedName(element) || element.getAttribute('aria-label')?.trim() || element.labels?.[0]?.innerText?.trim()
  const controlText = (element) => {
    if (!element.matches('button, [role="button"]') || !element.querySelector('[aria-hidden="true"]')) return element.innerText

    const copy = element.cloneNode(true)

    for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove()

    return copy.textContent.trim() || element.innerText
  }
  const label = (element) => short(fieldName(element) || controlText(element) || element.getAttribute('placeholder') || element.localName)

  const controlSelector = 'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="radio"], [role="slider"], [role="combobox"]'

  const navigation = [...root.querySelectorAll('nav, [role="navigation"]')].filter(isVisible).map(box)
  const nodes = [...root.querySelectorAll(controlSelector)]
    .filter(inScope)
    .filter((element) => isVisible(element) && !element.parentElement.closest(controlSelector))

  if (viewportOnly) {
    const active = document.activeElement
    const focus = active && active !== document.body && active !== document.documentElement ? label(active) : null
    const partialActions = []
    const visibleControls = []
    let offset = scrollY

    for (let node = active?.parentElement; node; node = node.parentElement) {
      offset = Math.max(offset, node.scrollTop)
    }

    const actions = nodes.filter((node) => !node.closest('nav, [role="navigation"], [inert], [aria-hidden="true"]'))
    const entries = new Map()

    if (actions.length) {
      await new Promise((resolve) => {
        const observer = new IntersectionObserver((batch) => {
          for (const entry of batch) entries.set(entry.target, entry)

          if (entries.size < actions.length) return

          observer.disconnect()
          resolve()
        })

        for (const action of actions) observer.observe(action)
      })
    }

    for (const action of actions) {
      const { boundingClientRect, intersectionRect } = entries.get(action)
      const { x, y, width, height } = intersectionRect

      if (width <= 0 || height < 1) continue

      const name = label(action)

      visibleControls.push(name)

      if (height >= boundingClientRect.height - 1 || !action.matches('button, input[type="submit"], [role="button"]')) continue

      partialActions.push({
        label: name,
        visible: Math.round(height),
        height: Math.round(boundingClientRect.height),
        viewport: true,
        box: { x, y, width, height },
      })
    }

    return { focus, offset: Math.round(offset), visibleControls, partialActions, navigation }
  }

  const range = document.createRange()
  const rectanglesOf = (node) => {
    range.selectNodeContents(node)

    return [...range.getClientRects()]
  }

  const isClipped = (element, rectangles) => {
    for (let node = element; node && node !== root.parentElement; node = node.parentElement) {
      const style = styleOf(node)

      if (/^(auto|scroll)$/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1) return false
      if (!/^(hidden|clip)$/.test(style.overflowX)) continue
      if (style.textOverflow.includes('ellipsis')) return false

      const left = node.getBoundingClientRect().left + node.clientLeft
      const right = left + node.clientWidth

      if (rectangles.some((rect) => rect.width > 1 && (rect.left < left - 1 || rect.right > right + 1))) return true
    }

    return false
  }

  const gridOverlap = (element, rectangles) => {
    for (let cell = element; cell && cell !== root; cell = cell.parentElement) {
      const style = styleOf(cell)

      if (style.overflowX !== 'visible' || ['absolute', 'fixed'].includes(style.position) || style.transform !== 'none') break
      if (!['grid', 'inline-grid'].includes(styleOf(cell.parentElement).display)) continue

      const bounds = cell.getBoundingClientRect()
      const spills = rectangles.filter((rect) => rect.left < bounds.left - 1 || rect.right > bounds.right + 1)

      if (!spills.length) continue

      for (const sibling of cell.parentElement.children) {
        if (cell === sibling || !isVisible(sibling) || ['absolute', 'fixed'].includes(styleOf(sibling).position)) continue

        const next = sibling.getBoundingClientRect()

        if (next.right > bounds.left + 1 && next.left < bounds.right - 1) continue

        for (const rect of spills) {
          if (rect.bottom <= next.top || rect.top >= next.bottom) continue

          const overlap = Math.min(rect.right, next.right) - Math.max(rect.left, next.left)

          if (overlap > 1) return Math.round(overlap)
        }
      }
    }
  }

  const texts = []
  const cellOverflows = []
  const clipped = []
  const crowded = []
  const truncated = []

  for (const element of elements) {
    const nodes = [...element.childNodes].filter((node) => node.nodeType === 3 && node.textContent.trim())

    if (!nodes.length || !isVisible(element) || element.closest('.sr-only, .visually-hidden') || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(element.tagName)) continue

    const text = nodes.map((node) => node.textContent.trim()).join(' ').replace(/\s+/g, ' ')

    if (element.matches('[aria-hidden="true"]') && !/[\p{L}\p{N}]/u.test(text)) continue

    const rectangles = nodes.flatMap(rectanglesOf)
    const lines = new Set(rectangles.filter((rect) => rect.width > 1).map((rect) => Math.round(rect.top))).size
    const style = styleOf(element)
    const background = backgroundOf(element)
    const [red, green, blue, alpha] = parseColor(style.color)
    const fontSize = Number.parseFloat(style.fontSize)
    const lineHeight = style.lineHeight === 'normal' ? fontSize * 1.2 : Number.parseFloat(style.lineHeight)
    const bounds = box(element)
    const overlap = gridOverlap(element, rectangles)

    if (overlap) cellOverflows.push({ label: clip(text, 60), overlap, box: bounds })
    if (isClipped(element, rectangles)) clipped.push({ label: clip(text, 60), box: bounds })

    if (style.textOverflow === 'ellipsis' && style.overflowX !== 'visible' && element.scrollWidth > element.clientWidth) {
      truncated.push({ label: clip(text, 60), needed: element.scrollWidth, available: element.clientWidth, navigation: Boolean(element.closest('nav, [role="navigation"]')), box: bounds })
    }

    const row = lines > 1 && element.closest('li, tr, [role="row"], [role="listitem"]')

    if (row && root.contains(row)) {
      const edge = box(row)
      const gap = Math.min(bounds.y - edge.y, edge.y + edge.height - bounds.y - bounds.height)

      if (gap < 4) crowded.push({ label: clip(text, 60), gap: Math.round(gap), box: bounds })
    }

    texts.push({
      text: text.slice(0, 80),
      color: blend([red, green, blue, alpha * opacityOf(element)], background),
      background,
      fontSize,
      fontWeight: Number(style.fontWeight),
      leading: Math.round((lineHeight / fontSize) * 100) / 100,
      lines,
      tabular: style.fontVariantNumeric.includes('tabular-nums'),
      disabled: Boolean(element.closest(':disabled, [aria-disabled="true"]')),
      navigation: Boolean(element.closest('nav, [role="navigation"]')),
      left: Math.round(((rectangles[0]?.left ?? 0) + scrollX) * 2) / 2,
      classes: String(element.className).slice(0, 160),
      box: bounds,
    })
  }

  const controls = nodes.map((element) => ({
    label: label(element),
    tag: element.tagName.toLowerCase(),
    role: element.getAttribute('role'),
    iconOnly: element.matches('button, a, [role="button"]') && !element.innerText?.trim(),
    navigation: Boolean(element.closest('nav, [role="navigation"]')),
    disabled: Boolean(element.closest(':disabled, [aria-disabled="true"]')),
    solid: element.matches('.text-ink-base:is(.bg-surface-gray-10, .bg-surface-blue-6, .bg-surface-red-7, .bg-surface-green-7)'),
    box: box(element),
  }))

  const fields = nodes.filter((node) => node.matches('input:not([type="button"], [type="submit"], [type="reset"], [type="image"]), textarea, select, [role="combobox"]'))
  const inputs = fields.map((node) => {
    const name = fieldName(node)
    const required = node.matches(':required, [aria-required="true"]')
    const invalid = node.getAttribute('aria-invalid') === 'true'
    const described = ['aria-describedby', 'aria-errormessage'].some((attr) =>
      references(node, attr).some((id) => document.getElementById(id)?.textContent.trim()),
    )

    const maxLength = node.maxLength >= 0 ? node.maxLength : undefined

    return { label: short(name || node.placeholder || node.localName), named: Boolean(name), required, invalid, described, maxLength, box: box(node) }
  })
  const placeholders = fields.filter((node) => node.matches(':placeholder-shown') && node.placeholder?.trim()).map((node) => {
    const style = getComputedStyle(node, '::placeholder')
    const background = backgroundOf(node)
    const [red, green, blue, alpha] = parseColor(style.color)
    const color = blend([red, green, blue, alpha * Number(style.opacity) * opacityOf(node)], background)

    return {
      label: label(node),
      color,
      background,
      fontSize: Number.parseFloat(style.fontSize),
      fontWeight: Number(style.fontWeight),
      disabled: Boolean(node.closest(':disabled, [aria-disabled="true"]')),
      box: box(node),
    }
  })
  const groupSelector = '[role="radiogroup"], [role="tablist"]'
  const groups = elements.filter((node) => node.matches(groupSelector) && isVisible(node)).map((node) => {
    const radio = node.matches('[role="radiogroup"]')
    const options = nodes.filter((item) => item.closest(groupSelector) === node && item.matches(radio ? '[role="radio"], input[type="radio"]' : '[role="tab"]'))
    const active = options.filter((item) => !item.closest(':disabled, [aria-disabled="true"], [inert]'))
    const selected = options.filter((item) => item.matches(radio ? 'input:checked, [aria-checked="true"]' : '[aria-selected="true"]'))

    return {
      label: short(fieldName(node) || node.querySelector('legend')?.innerText || options.map(label).join(', ')),
      role: node.getAttribute('role'),
      options: options.map(label),
      selected: selected.map(label),
      tabStops: active.filter((item) => item.tabIndex >= 0).length,
      custom: options.every((item) => !item.matches('input')) && !node.hasAttribute('aria-activedescendant') && !node.closest('[role="toolbar"]'),
      multiple: !radio && node.getAttribute('aria-multiselectable') === 'true',
      box: box(node),
    }
  }).filter((group) => group.options.length)
  const brokenReferences = nodes.flatMap((node) => {
    const attrs = ['aria-labelledby', 'aria-describedby', 'aria-errormessage']
    const missing = attrs.filter((attr) => references(node, attr).some((id) => !document.getElementById(id)))

    return missing.length ? [{ label: label(node), missing, box: box(node) }] : []
  })

  const hasEdge = (style) => ['Top', 'Right', 'Bottom', 'Left'].filter((side) => Number.parseFloat(style[`border${side}Width`]) >= 1 && parseColor(style[`border${side}Color`])[3] > 0).length >= 3
  const isPreviewFrame = (element) => scope && element.parentElement === root && element.matches('div.overflow-hidden.rounded-6.border')

  const boxes = elements
    .filter((element) => {
      if (isPreviewFrame(element) || element.matches(controlSelector) || !isVisible(element)) return false

      const style = styleOf(element)
      const rect = element.getBoundingClientRect()
      const filled = parseColor(style.backgroundColor)[3] > 0 && backgroundOf(element).join() !== backgroundOf(element.parentElement).join()

      return rect.width >= 120 && rect.height >= 40 && Number.parseFloat(style.borderTopLeftRadius) >= 4 && (hasEdge(style) || filled)
    })
    .map((element, index, all) => {
      const style = styleOf(element)

      return { label: clip(label(element), 40), nested: all.some((other) => other !== element && other.contains(element)), padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(Number.parseFloat), box: box(element) }
    })

  const scrollRoot = scope ? root : document.documentElement
  const scrollers = [...scrollRoot.querySelectorAll('[data-audit-scroller]')].filter(inScope)

  if (scrollRoot.hasAttribute('data-audit-scroller')) scrollers.unshift(scrollRoot)

  const scrollEnds = scrollers.map((element) => Number(element.getAttribute('data-audit-scroller')))

  const dashed = elements
    .filter((element) => isVisible(element) && element.getBoundingClientRect().width >= 16 && ['Top', 'Right', 'Bottom', 'Left'].some((side) => /dashed|dotted/.test(styleOf(element)[`border${side}Style`])))
    .map((element) => ({ label: clip(label(element), 40), box: box(element) }))

  const alerts = [...root.querySelectorAll('[role="alert"]')].filter(inScope).filter(isVisible).map(label)
  const charts = [...root.querySelectorAll('[role="img"]')].filter(inScope).filter(isVisible)
    .filter((node) => node.clientWidth > 100 && node.clientHeight > 60)
    .map((node) => ({ label: node.getAttribute('aria-label'), box: box(node) }))
  const rows = [...root.querySelectorAll('li, tr, [role="row"], [role="listitem"]')].filter(inScope).filter(isVisible)
    .filter((node) => !node.querySelector('li, tr, [role="row"], [role="listitem"]') && /\d/.test(node.innerText))
    .map((node) => ({ label: node.innerText.trim().replace(/\s+/g, ' ').slice(0, 140), box: box(node) }))
  const rootBox = box(root)
  const scopedScrollWidth = () => {
    const children = [...root.children].filter(inScope)

    if (children.length === 1 && isPreviewFrame(children[0])) return children[0].clientWidth
    if (styleOf(root).overflowX !== 'visible') return rootBox.width

    const left = root.getBoundingClientRect().left
    const width = children.reduce((width, element) => {
      const rect = element.getBoundingClientRect()
      const overflow = styleOf(element).overflowX === 'visible' ? Math.max(0, element.scrollWidth - element.clientWidth) : 0

      return Math.max(width, rect.right - left + overflow)
    }, rootBox.width)

    return Math.round(width)
  }

  return {
    origin: scope ? { x: rootBox.x, y: rootBox.y } : { x: 0, y: 0 },
    viewport: { width: innerWidth, height: innerHeight },
    scrollEnds,
    scrollWidth: scope ? scopedScrollWidth() : document.documentElement.scrollWidth,
    dashed,
    page: scope ? { width: rootBox.width, height: rootBox.height } : { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
    texts,
    navigation,
    controls,
    inputs,
    placeholders,
    groups,
    brokenReferences,
    cellOverflows,
    clipped,
    truncated,
    alerts,
    charts,
    rows,
    crowded,
    boxes,
  }
}
