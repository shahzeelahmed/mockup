const currency = 'INR'
const team = 'demo'

const server = (name, plan, region, rate, status) => ({
  name: 'sub-' + name, resource_id: 'vm-' + name, server: name, has_server: true, gateway_url: 'https://simulation.invalid', plan, plan_title: plan,
  cluster: region, region, billing_cycle: 'Monthly', account_standing: 'Active', status, enabled: 1, monthly_rate: rate, currency, project: null, project_title: null,
})

const starter = 'Starter — 1 vCPU / 2 GB'
const trial = 'Trial — 1 vCPU / 1 GB'
const servers = [
  server('acme-1', starter, 'Par 2', 1500, 'Stopped'),
  server('new-ubuntu', trial, 'Par 2', 750, 'Stopped'),
  server('test-final', trial, 'Par 2', 750, 'Terminated'),
  ...['acme-2', 'e2e-socket', 'e2e-final', 'e2e-check-3', 'e2e-check-1'].map((name) => server(name, starter, 'Par 2', 1500, 'Terminated')),
  ...['test-new-blr', 'vm-blr1'].map((name) => server(name, starter, 'Blr1', 1500, 'Terminated')),
]
const service = (service_subject, title, resource_type, unit, allowance) => ({
  service_subject, title, plan: title, resource_type, unit, period_usage: 0, allowance, settlement_mode: 'Postpaid', currency, status: 'Active',
})
const services = [service('svc-storage', 'Object Storage Plan', 'Object Storage', 'GB', 100), service('svc-ai', 'AI Usage', 'AI Tokens', 'Nos', 0)]
const line = (item, resource_type, amount, name) => ({ item, kind: name ? 'Plan' : 'Usage', resource_type, amount, currency, project_title: null, ...(name && { server: name, server_id: 'vm-' + name }) })
const tier = (name, sequence, max_spend, max_resource_count, min_paid_invoices, min_cumulative_paid) => ({ tier: name, sequence, max_spend, max_resource_count, min_paid_invoices, min_cumulative_paid, min_tenure_months: 0 })
const tiers = [tier('t0', 0, 5000, 2, 0, 0), tier('t1', 1, 25000, 5, 1, 0), tier('t2', 2, 100000, 20, 2, 10000), tier('Advance', 3, 250000, 50, 4, 43048)]
const card = { name: 'pm-1', method_type: 'Card', status: 'Active', display_label: 'Visa •••• 4242', is_default: 1, priority: 1, reauth_required: 0, expiry_month: 8, expiry_year: 2028, needs_replacing: false }
const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const entry = (name, entry_type, amount, running_balance, note, created_at) => ({
  name, entry_type, amount, running_balance, note, created_at, currency, tax_amount: 0, tax_label: null, has_receipt: false, reference_type: null,
})
const ledger = [
  entry('credit-2', 'Debit', 1200, 0, 'July invoice', '2026-07-31 10:00:00'),
  entry('credit-1', 'Credit', 1200, 1200, 'Top-up', '2026-07-02 10:00:00'),
]

const repliesFor = (scenario, params) => {
  const isNew = scenario === 'new-team'
  const isOverdue = !isNew && scenario !== 'topup'
  const extra = scenario === 'small-share' ? 1 : 0
  const subtotal = isNew ? 0 : 2412.5 + extra
  const tax = Math.round(subtotal * 18) / 100
  const total = subtotal + tax
  const months = labels.map((label, index) => {
    const amount = !isNew && label === 'Aug' ? 1548.38 : 0

    return { month: '2026-' + String(index + 1).padStart(2, '0'), label, subtotal: amount, total: amount, tax: 0 }
  }).slice(-Number(params.months || 12))
  const invoiced = months.reduce((sum, month) => sum + month.total, 0)
  const nextPayment = {
    currency, amount: total, tax_note: 'incl. GST 18%', charge_on: '2027-01-01', invoice: null, period_end: '2026-12-31', collection_mode: 'Prepaid', method: null,
    will_auto_charge: false, debit_held: false, blockers: [], payment_in_progress_since: null, next_retry_on: null, suspends_on: isOverdue ? '2027-01-03' : null, suspended_since: null,
  }
  const invoice = { invoice: 'INV-0001', name: 'INV-0001', status: 'Overdue', is_issued: true, period_start: '2026-08-01', period_end: '2026-08-31', due_date: '2026-09-05', total: 1548.38, outstanding: 1548.38, currency }

  const isEarlier = isOverdue && params.from_date > invoice.period_start

  return {
    my_teams: [{ name: team, label: 'Demo team', logo: null, owner: 'demo', role: 'Owner', members: 1, created: '2026-01-01', onboarding: [], status: 'Active' }],
    my_capabilities: ['server:view', 'server:create', 'server:power', 'server:resize', 'billing:view', 'billing:manage', 'service:view', 'team:edit', 'team:manage_members'],
    my_profile: {}, my_invitations: [], list_team_roles: [], list_support_access: [], list_instances: [],
    registry: { team, servers: [], sites: [], creations: [] },
    get_billing_profile: { team, currency, legal_name: 'Demo', complete: true, missing: [], currency_locked: true, supported_currencies: ['INR'] },
    get_team_overview: { team, tier: 't2', max_spend: 100000, standing: 'Active', resources: 5, clusters: 1, currency },
    get_forecast: {
      period_start: '2026-12-01', period_end: '2026-12-31', projected_total: total, subtotal, measured: subtotal, estimated: 0, has_estimates: false,
      tax_amount: tax, tax_type: 'IGST', tax_label: 'GST 18%', tax_note: 'incl. GST 18%', limit_tax_note: null, credit_balance: 0, expected_collection: total,
      shortfall: total, days_remaining: 11, currency, credit_alert: !isNew, previous_total: 0, previous_label: null,
      line_items: isNew ? [] : [
        line('Starter', 'Compute', 1500, 'acme-1'), line('Trial', 'Compute', 750, 'new-ubuntu'), line('Snapshot storage: 25 GB', 'Snapshot storage: 25 GB', 162.5),
        ...(extra ? [line('AI Usage', 'AI Usage', extra)] : []),
      ],
    },
    get_credit_balance: { balance: 0, currency, expiring: [] },
    credit_ledger: isNew ? [] : ledger,
    list_payment_methods: isOverdue ? [card] : [], list_invoices: isOverdue ? [invoice] : [], list_payment_attempts: [],
    list_subscriptions: isNew ? [] : servers,
    list_projects: [],
    get_next_payment: nextPayment,
    get_payment_schedule: { ...nextPayment, notices: [], if_unpaid: [] },
    get_topup_options: { currency, instruments: ['UPI', 'Card', 'Netbanking'].map((name) => ({ instrument: name, label: name })), gst_rate: 18, tax_label: 'IGST 18%' },
    get_cycle_costs: { currency, total: isNew ? 0 : 2250, items: isNew ? [] : servers.map((row) => ({ resource_id: row.resource_id, title: row.server, amount: row.status === 'Stopped' ? row.monthly_rate : 0, currency })) },
    get_trust_tier: {
      team, currency, current: tiers[2], next: tiers[3], is_top_tier: false, spending_limit: 100000, running_monthly: subtotal,
      progress: { resources_used: isNew ? 0 : 5, paid_invoices: 1, cumulative_paid: 1548, first_paid_at: '2026-07-31', last_paid_invoice_amount: 1200 }, all_levels: tiers,
    },
    get_metered_services: { services: isNew ? [] : services },
    get_spend_history: { currency, total: invoiced, invoice_count: invoiced ? 1 : 0, months, by_product: [], by_region: [] },
    get_statement: { currency, opening_outstanding: isEarlier ? invoice.outstanding : 0, closing_outstanding: isOverdue && !isEarlier ? invoice.outstanding : 0, rows: isOverdue && !isEarlier ? [invoice] : [], entries: [] },
    get_tax_summary: { currency, total_tax: 0, total_withheld: 0, by_type: [] },
    get_billing_settings: { team, min_balance: 0, spend_alert_threshold: scenario === 'alert-fails' ? 2500 : 0, payment_day: 1, payment_day_changes_left: 1, last_payment_day: 10, payment_day_changes_per_cycle: 1, suspension_day: 15, last_payment_day_with_retries: 7 },
    get_billing_standing: { overdue: null, held: null },
    get_collection_status: {
      action_required: false, choice: 'Automatic', charged_method: null, manual_offered: true, reason: null, threshold: null, projected_total: total, wallet_balance: 0, shortfall: total, currency,
      top_up_due: isOverdue || isNew ? null : {
        amount: 2500, amount_with_gst: 2950, date: '2027-01-01', limit: 0, has_method: false, includes_earlier_gst: false,
        labels: { amount: '₹ 2,500.00', amount_with_gst: '₹ 2,950.00', tax_label: 'GST 18%', payment_date: '1 January 2027', limit: null, limit_tax_note: null },
      },
    },
    get_payment_method_options: { currency, instruments: [], methods: [] },
    list_notifications: { items: [], unread: 0, has_next_page: false }, notification_badge: { unread: 0 },
  }
}

const failing = { 'bill-fails': 'get_forecast', 'wallet-fails': 'get_credit_balance', 'table-fails': 'list_subscriptions', 'alert-fails': 'get_billing_settings' }
const failure = (status, message) => Response.json({ message, errors: [{ type: 'SimulationError', message }] }, { status })

export const fixtureFetch = (scenario, report) => async (input, init = {}) => {
  const url = new URL(input.url ?? input, 'https://simulation.invalid')
  const match = url.pathname.match(/^\/api\/(v2\/)?method\/central\.[a-z_.]+\.([a-z_]+)$/)
  const name = match?.[2]
  const respond = (response) => {
    report(name ?? 'blocked', response.status)

    return response
  }

  if (url.origin !== 'https://simulation.invalid' || (init.method || input.method || 'GET').toUpperCase() !== 'GET' || !name) {
    return respond(failure(403, 'This action is blocked in the simulator.'))
  }

  await new Promise((resolve) => setTimeout(resolve, scenario === 'loading' && !name.startsWith('my_') ? 6000 : 95))

  if (failing[scenario] === name) return respond(failure(500, 'Internal Server Error'))

  const replies = repliesFor(scenario, Object.fromEntries(url.searchParams))

  if (!Object.hasOwn(replies, name)) return respond(failure(403, 'Unknown request blocked.'))

  return respond(Response.json(match[1] ? { data: replies[name] } : { message: replies[name] }))
}
