export const install = ({ fail, delay, bump, fill, status }) => {
  const bumpNumbers = (item) => {
    if (typeof item === 'number') return item + 1234
    if (Array.isArray(item)) return item.map(bumpNumbers)
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).map(([key, entry]) => [key, bumpNumbers(entry)]))

    return item
  }
  const sample = { name: 'sweep-sample-1', title: 'Sweep sample', label: 'Sweep sample' }
  const isEmpty = (item) => item == null || (Array.isArray(item) && !item.length)
  const fillEmpty = (item) => {
    if (isEmpty(item)) return [{ ...sample }]
    if (Array.isArray(item) || typeof item !== 'object') return item

    return Object.fromEntries(Object.entries(item).map(([key, entry]) => [key, Array.isArray(entry) && !entry.length ? [{ ...sample }] : entry]))
  }
  const expire = (item) => {
    if (Array.isArray(item)) return item.map(expire)
    if (!item || typeof item !== 'object') return item

    return Object.fromEntries(Object.entries(item).map(([key, entry]) => [key, key === 'status' && typeof entry === 'string' ? 'Expired' : expire(entry)]))
  }
  const statusLabels = (item) => {
    if (Array.isArray(item)) return item.flatMap(statusLabels)
    if (!item || typeof item !== 'object') return []

    const own = typeof item.status === 'string' ? Object.entries(item).filter(([key, entry]) => key !== 'status' && typeof entry === 'string' && entry.length > 2).map(([, entry]) => entry) : []

    return [...own, ...Object.values(item).flatMap(statusLabels)]
  }
  const isThin = (item) => isEmpty(item) || (!Array.isArray(item) && typeof item === 'object' && Object.values(item).some(Array.isArray) && Object.values(item).filter(Array.isArray).every((entry) => !entry.length))
  const inner = (body) => body && typeof body === 'object' && !Array.isArray(body) && ('data' in body || 'message' in body) ? ['data' in body ? 'data' : 'message', body.data ?? body.message] : [null, body]
  const change = (body, edit) => {
    const [key, value] = inner(body)

    return key ? { ...body, [key]: edit(value) } : edit(value)
  }
  const sweep = { pending: 0, last: 0, requests: [], unknown: [], shapes: {}, boxes: {}, ready: false, statusRead: false }
  const watchStatus = (item) => {
    if (Array.isArray(item)) return item.map(watchStatus)
    if (!item || typeof item !== 'object') return item

    const copy = Object.fromEntries(Object.entries(item).map(([key, entry]) => [key, watchStatus(entry)]))

    if (typeof item.status === 'string') {
      Object.defineProperty(copy, 'status', { enumerable: true, get: () => {
        sweep.statusRead = true

        return item.status
      } })
    }

    return copy
  }
  const watchedTexts = new Set()

  if (status?.length) {
    const parse = JSON.parse

    JSON.parse = (text, reviver) => {
      const value = parse(text, reviver)

      return watchedTexts.has(text) ? watchStatus(value) : value
    }
  }
  const touch = () => { sweep.last = performance.now() }
  const visible = (node) => node.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && node.getClientRects().length > 0
  const compact = (value) => (value || '').replace(/\s+/g, ' ').trim()
  const boxOf = (node) => {
    const { x, y, width, height } = node.getBoundingClientRect()

    return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
  }
  const spoken = (node) => {
    if (!node.querySelector('[aria-hidden="true"]')) return node.innerText

    const copy = node.cloneNode(true)

    for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove()

    return copy.textContent.trim() || node.innerText
  }
  const nameOf = (node) => compact(node.getAttribute('aria-label') || spoken(node) || node.title).slice(0, 60)
  const panels = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], aside')].filter((node) => visible(node) && node.getBoundingClientRect().width > 120)
  const popups = () => [...document.querySelectorAll('[role="menu"], [role="listbox"]')].filter(visible)
  const lines = (root = document.body) => root.innerText.split('\n').map(compact).filter(Boolean)
  const rows = () => {
    const groups = new Map()

    for (const node of document.querySelectorAll('div, li, button, a')) {
      const style = getComputedStyle(node)

      if (style.display !== 'grid' || node.children.length < 3 || node.closest('table, [role="table"], [role="grid"], [role="dialog"], aside') || !visible(node)) continue

      const columns = style.gridTemplateColumns

      if (columns.split(' ').length < 3 || node.getBoundingClientRect().height > 90) continue
      if (!groups.has(columns)) groups.set(columns, [])

      groups.get(columns).push(node)
    }

    return [...groups.values()].filter((group) => group.length >= 4).sort((first, second) => second.length - first.length)[0] ?? []
  }
  const countRows = (columns) => [...document.querySelectorAll('div, li, button, a')].filter((node) => getComputedStyle(node).gridTemplateColumns === columns && node.children.length >= 3 && visible(node)).length
  const buttons = () => [...document.querySelectorAll('button')].filter((node) => visible(node) && !node.matches('[role="radio"], [role="tab"], [role="switch"], [role="checkbox"], [role="combobox"]') && !node.closest('[role="dialog"], aside, nav'))
  const focusable = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'

  Object.assign(sweep, { touch, visible, compact, boxOf, nameOf, panels, popups, lines, rows, countRows, buttons, focusable })
  window.__sweep = sweep
  window.postMessage = (message) => {
    if (message?.type === 'layout') sweep.boxes = message.value.boxes
    if (message?.type === 'ready') sweep.ready = true
  }

  let handler

  Object.defineProperty(window, 'fetch', {
    configurable: true,
    get: () => handler,
    set: (original) => {
      handler = async (input, init) => {
        const name = new URL(input.url ?? input, location.href).pathname.split(/[/.]/).pop()

        sweep.pending++
        sweep.requests.push(name)
        touch()

        try {
          if (delay && !name.startsWith('my_')) await new Promise((resolve) => setTimeout(resolve, delay))
          if (fail?.includes(name)) return Response.json({ message: 'Internal Server Error', errors: [{ type: 'SimulationError', message: 'Internal Server Error' }] }, { status: 500 })

          const response = await original(input, init)

          if (response.status === 403) sweep.unknown.push(name)
          if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return response

          let body = await response.clone().json()
          const [, value] = inner(body)

          sweep.shapes[name] = { thin: isThin(value), labels: [...new Set(statusLabels(value))].slice(0, 40) }

          if (fill?.includes(name) && isThin(value)) body = change(body, fillEmpty)
          if (status?.includes(name)) body = change(body, expire)
          if (bump?.includes(name)) body = bumpNumbers(body)

          if (!fill?.includes(name) && !status?.includes(name) && !bump?.includes(name)) return response

          const text = JSON.stringify(body)

          if (status?.includes(name)) watchedTexts.add(text)

          const reply = new Response(text, { status: response.status, headers: { 'content-type': 'application/json' } })

          if (status?.includes(name)) Object.defineProperty(reply, 'json', { value: async () => watchStatus(body) })

          return reply
        } finally {
          sweep.pending--
          touch()
        }
      }
    },
  })

  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(touch).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
}

export const isQuiet = (ignoreRequests) => {
  const { ready, pending, last } = window.__sweep

  return ready && (ignoreRequests || pending === 0) && performance.now() - last > 400
}

export const snapshot = () => {
  const { lines, boxes, requests, unknown, compact, visible, boxOf } = window.__sweep
  const headings = [...document.querySelectorAll('h1, h2, h3')].filter(visible).map((node) => ({
    level: node.localName, text: compact(node.innerText).slice(0, 60), size: getComputedStyle(node).fontSize, weight: getComputedStyle(node).fontWeight, box: boxOf(node),
  }))
  const shares = [...document.querySelectorAll('li, tr, [role="row"], dl > div')].filter(visible).map((node) => compact(node.innerText)).filter((text) => text.length < 160)

  return { lines: lines(), boxes, headings, shares, requests: [...new Set(requests)], unknown: [...new Set(unknown)], shapes: window.__sweep.shapes }
}

export const listButtons = () => {
  const { buttons, nameOf, boxOf, compact, rows } = window.__sweep
  const table = rows()

  return buttons().map((node, index) => {
    node.setAttribute('data-sweep', index)

    const card = node.closest('[role="alert"], [data-layout="banner"]') ? 'banner' : compact(node.closest('section')?.querySelector('h1, h2, h3')?.innerText)
    const home = node.closest('[role="alert"], [data-layout="banner"], dl > div, li')

    return {
      index, card, name: nameOf(node), box: boxOf(node), disabled: node.matches(':disabled, [aria-disabled="true"]'),
      row: table.some((row) => row.contains(node)), money: compact(home?.innerText).match(/\p{Sc}\s*\d[\d,]*(?:\.\d+)?k?/gu) ?? [],
    }
  })
}

export const describeOpen = (index) => {
  const { panels, popups, lines, compact, boxOf } = window.__sweep
  const opener = document.querySelector('[data-sweep="' + index + '"]')
  const panel = panels().at(-1)
  const state = opener && ['aria-pressed', 'aria-expanded', 'aria-checked', 'aria-selected', 'aria-current'].find((attr) => opener.hasAttribute(attr))

  if (!panel) return { kind: popups().length ? 'popup' : 'none', exposes: Boolean(state), text: lines().join('\n') }

  const box = boxOf(panel)

  for (const node of document.querySelectorAll('[data-sweep-panel]')) node.removeAttribute('data-sweep-panel')

  panel.setAttribute('data-sweep-panel', '')

  return {
    kind: 'panel',
    modal: panel.matches('[role="dialog"], [role="alertdialog"]'),
    focusInside: panel.contains(document.activeElement),
    covers: box.width >= innerWidth * 0.9 && box.height >= innerHeight * 0.8,
    name: compact(panel.getAttribute('aria-label') || document.getElementById(panel.getAttribute('aria-labelledby'))?.innerText || ''),
    text: lines(panel).join('\n'),
    requests: [...new Set(window.__sweep.requests)],
    inputs: [...panel.querySelectorAll('input')].map((input) => input.value),
    box,
  }
}

export const afterEscape = (index) => {
  const { panels } = window.__sweep
  const opener = document.querySelector('[data-sweep="' + index + '"]')

  return { closed: !panels().length, returned: Boolean(opener) && document.activeElement === opener }
}

export const isFocusInside = () => Boolean(window.__sweep.panels().at(-1)?.contains(document.activeElement))

export const measureSqueeze = () => {
  const { visible, compact, panels, boxOf } = window.__sweep
  const panel = panels().at(-1)
  const items = []

  for (const node of document.querySelectorAll('section, section *')) {
    if (!visible(node) || panel?.contains(node) || node.closest('svg')) continue

    const own = [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim())
    const overflow = node.scrollWidth > node.clientWidth + 2 && node.clientWidth > 0 && getComputedStyle(node).display !== 'inline'

    if (!own && !overflow && !node.matches('dl > div')) continue

    const height = Number.parseFloat(getComputedStyle(node).lineHeight) || 16

    items.push({ text: compact(node.innerText).slice(0, 50), lines: own ? Math.round(node.getBoundingClientRect().height / height) : 0, height: node.matches('dl > div') ? Math.round(node.getBoundingClientRect().height) : 0, overflow: overflow ? node.scrollWidth - node.clientWidth : 0, box: boxOf(node) })
  }

  return items
}

export const measureTable = () => {
  const { rows, compact, boxOf, nameOf } = window.__sweep
  const table = rows()

  if (!table.length) return null

  const columns = getComputedStyle(table[0]).gridTemplateColumns
  const cells = (node) => [...node.children].map((child) => compact(child.innerText))

  return { columns, count: table.length, header: cells(table[0]), first: cells(table[1]), box: boxOf(table[0]), names: table.flatMap((row) => [...row.querySelectorAll('button')].map(nameOf)) }
}

export const readAlerts = (index) => {
  const { visible, compact } = window.__sweep
  const own = document.querySelector(`[data-sweep-choice="${index}"]`)?.closest('section, article')

  return [...document.querySelectorAll('[role="alert"], [data-layout="banner"]')].filter((node) => visible(node) && !own?.contains(node)).map((node) => compact(node.innerText))
}

export const listChoices = () => {
  const { visible, compact, boxOf } = window.__sweep

  return [...document.querySelectorAll('[role="radio"], [role="tab"]')].filter((node) => visible(node) && !node.matches('[aria-checked="true"], [aria-selected="true"], :disabled') && !node.closest('[role="dialog"], aside, nav')).map((node, index) => {
    node.setAttribute('data-sweep-choice', index)

    return { index, name: compact(node.getAttribute('aria-label') || node.innerText).slice(0, 40), box: boxOf(node) }
  })
}

export const listHoverHints = () => {
  const { visible, focusable, compact, boxOf } = window.__sweep
  const nodes = [...document.querySelectorAll('[data-state="closed"], [title]')].filter((node) => visible(node) && !node.closest('a[href], button, label, summary') && !node.matches(focusable) && !node.querySelector(focusable) && !node.closest('svg, nav'))

  return nodes.map((node, index) => {
    node.setAttribute('data-sweep-hint', index)

    return { index, text: compact(node.innerText).slice(0, 50), box: boxOf(node) }
  })
}

export const listNumberFields = () => [...(window.__sweep.panels().at(-1)?.querySelectorAll('input[type="number"], input[inputmode="decimal"], input[inputmode="numeric"]') ?? [])].map((node, index) => {
  node.setAttribute('data-sweep-field', index)

  return { index, label: window.__sweep.compact(node.labels?.[0]?.innerText || node.getAttribute('aria-label') || node.placeholder || 'Number field') }
})

export const readField = (index) => {
  const { panels, compact, visible } = window.__sweep
  const panel = panels().at(-1)
  const input = panel.querySelector('[data-sweep-field="' + index + '"]')
  const actions = [...panel.querySelectorAll('button')].filter((node) => visible(node) && !/^(close|cancel|back)$/i.test(compact(node.innerText || node.getAttribute('aria-label'))))
  const action = actions.find((node) => node.type === 'submit') ?? actions.at(-1)
  const told = input.getAttribute('aria-invalid') === 'true' || [...panel.querySelectorAll('[role="alert"]')].some(visible)

  return { action: compact(action?.innerText), enabled: Boolean(action) && !action.matches(':disabled, [aria-disabled="true"]'), told, text: compact(panel.innerText) }
}
