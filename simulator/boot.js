import { fixtureFetch } from 'simulated/fixtures'
import { notify } from './channel'

for (const name of ['localStorage', 'sessionStorage']) {
  const items = new Map()

  Object.defineProperty(window, name, { value: {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
    clear: () => items.clear(),
  } })
}

Object.defineProperty(document, 'cookie', { get: () => '', set: () => {} })
window.features = { public_ipv4: true, public_ipv6: true, firewall: true }
window.__ = (value) => value
window.scenario = document.documentElement.dataset.scenario
const fixtures = fixtureFetch(window.scenario, (name, status) => notify('request', { name, status }))
let inFlight = 0
let quietTimer

export const settle = () => {
  clearTimeout(quietTimer)
  quietTimer = setTimeout(() => {
    if (!inFlight) notify('settled')
  }, 150)
}

window.fetch = (...args) => {
  inFlight++
  clearTimeout(quietTimer)

  return fixtures(...args).finally(() => {
    inFlight--
    settle()
  })
}
window.open = () => null

document.addEventListener('click', (event) => {
  if (!event.target.closest('a')) return

  event.preventDefault()
  notify('notice', 'Links stay inside the simulation.')
}, true)
