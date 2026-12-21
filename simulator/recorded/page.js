import Page from 'simulated/component'
import profile from 'simulated/profile.json'
import { namedTargets } from './targets.js'

const stub = { render: () => null }
const { path, name, fullPath, names } = profile.route

export const routes = [
  { path, name, component: Page },
  ...(path === '/' ? [] : [{ path: '/', redirect: fullPath }]),
  ...names.map((other) => ({ path: '/__route/' + other, name: other, component: stub })),
]

let found

export const scroller = () => {
  if (found?.isConnected) return found

  found = [...document.querySelectorAll('main *')].find((node) => node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY) && node.clientHeight > innerHeight / 2)

  return found
}

export const targets = namedTargets

export const prepare = () => true
