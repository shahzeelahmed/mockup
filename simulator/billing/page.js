import BillingOverviewPage from '@/pages/billing/BillingOverviewPage.vue'

const stub = { render: () => null }

export const routes = [
  { path: '/', component: BillingOverviewPage },
  ...['Billing', 'BillingInvoices', 'BillingSubscriptions', 'ObjectStorage', 'Server'].map((name) => ({ path: '/' + name, name, component: stub })),
]

const all = (selector) => [...document.querySelectorAll(selector)]
const find = (selector, text) => all(selector).find((node) => node.textContent.trim().startsWith(text) && node.getClientRects().length)
const card = (title) => find('section h2', title)?.closest('section')
const row = (label) => find('dl dt', label)?.closest('dl > div')

export const scroller = () => document.querySelector('section h2')?.closest('[data-slot="scroll-area-viewport"]')

export const targets = () => {
  const table = card('Subscriptions')

  return {
    overdue: all('[role="alert"], [data-layout="banner"]').find((node) => node.textContent.includes('overdue')),
    range: all('[role="radiogroup"]').find((node) => node.textContent.includes('12M')),
    banner: all('[role="alert"], [data-layout="banner"]').find((node) => !node.textContent.includes('overdue')),
    month: document.querySelector('section h2'),
    bill: find('section span', 'Estimated bill')?.parentElement,
    breakdown: find('button', 'See breakdown'),
    tabs: card('Breakdown')?.querySelector('[role="radiogroup"]'),
    shares: card('Breakdown')?.querySelector('ul') || card('Breakdown')?.querySelector('p'),
    payments: card('Payments'),
    wallet: row('Wallet balance'),
    'payment-date': row('Next payment date'),
    budget: row('Budget alert'),
    subscriptions: find('section h2', 'Subscriptions'),
    search: table?.querySelector('input'),
    filters: table?.querySelector('[role="combobox"]'),
    group: find('button', 'Group by project'),
    stop: find('button', 'Stop all servers'),
    columns: find('section > div > span', 'Subscription')?.parentElement,
    'first-row': find('section span', 'acme-1'),
    plan: find('section span', 'Starter ·') || find('section span', 'Unassigned ·') || find('section span', 'Unassigned'),
    menu: document.querySelector('[aria-label="Subscription actions"]'),
    footer: find('footer span', 'Showing'),
    spend: find('section h2', 'Spend') || find('h2, h3', 'Spend'),
    limits: find('section h2', 'Limits'),
    tier: find('section h2', 'Limits')?.nextElementSibling,
    monthly: find('dt', 'Monthly cost'),
    close: document.querySelector('aside [aria-label="Close"]'),
    amount: document.querySelector('[role="dialog"] input'),
  }
}

const openers = { panel: 'Wallet history', 'alert-form': 'Set alert' }

export const prepare = () => {
  const label = openers[window.scenario]

  if (!label) return true

  const button = find('button', label)

  if (!button || !targets().footer) return false

  button.click()

  return true
}
