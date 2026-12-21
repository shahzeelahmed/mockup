import NewServerPage from '@/pages/servers/NewServerPage.vue'

export const routes = [{ path: '/:pathMatch(.*)*', component: NewServerPage }]
export const scroller = () => document.querySelector('.scrollbar-none.h-full')

const find = (selector, text) => [...document.querySelectorAll(selector)].find((node) => node.textContent.trim() === text)
const section = (text) => find('h2', text)?.closest('section')
export const targets = () => ({
  name: document.querySelector('.vt-server-form input[maxlength]'),
  images: document.querySelector('[aria-label="Select an image"]'),
  alert: document.querySelector('.vt-server-form [role="alert"]'),
  retry: find('button', 'Retry images') || find('button', 'Retry plans'),
  region: document.querySelector('[aria-label="Region"] button'),
  plan: section('Plan'),
  map: document.querySelector('.vt-server-map'),
  summary: document.querySelector('.vt-server-summary'),
  memory: find('dt', 'RAM') || find('dt', 'Memory'),
  create: [...document.querySelectorAll('.create-button')].find((node) => node.getClientRects().length),
  pin: document.querySelector('.vt-server-map button[aria-label]'),
  form: document.querySelector('.vt-server-form'),
  build: section('Image')?.querySelector('[role="combobox"]'),
  network: section('Network'),
  ssh: find('label', 'SSH keys')?.parentElement,
  price: document.querySelector('.vt-server-summary p.tabular-nums'),
})

export const prepare = () => {
  if (!['validation', 'edge'].includes(window.scenario)) return true

  const plan = section('Plan')?.querySelector('button[role="radio"]:enabled, button[aria-pressed="false"]:enabled')
  const field = targets().name

  if (!field || !plan) return false

  if (window.scenario === 'edge') {
    field.value = 'Production infrastructure for international operations 000001'.slice(0, 60)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }

  plan.click()

  if (window.scenario === 'validation') {
    requestAnimationFrame(() => {
      if (!field.value) targets().create?.click()
    })
  }

  return true
}
