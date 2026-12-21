const region = (id, display_name, country_code, latitude, longitude) => ({
  region: id, status: 'Active', display_name, country_code, latitude, longitude, reachable: true,
})

const paris = region('paris', 'Paris (staging)', 'FR', 48.86, 2.35)
const regions = [paris, region('mumbai', 'Mumbai', 'IN', 19.08, 72.88), region('virginia', 'Virginia', 'US', 38.98, -77.49)]
const offerings = [{ name: 'pilot', title: 'Frappe' }, { name: 'apps', title: 'Apps' }, { name: 'ubuntu', title: 'Ubuntu' }]

const plan = (title, rate, cores, memory, disk) => ({
  title, plan: title.toLowerCase(), currency: 'USD', billing_cycle: 'Monthly', rate,
  includes: [
    { resource_type: 'Compute', quantity: cores, unit: 'vCPU' },
    { resource_type: 'Memory', quantity: memory, unit: 'GB' },
    { resource_type: 'Disk', quantity: disk, unit: 'GB' },
  ],
})

const builds = (offering) => ({
  next_offset: null,
  items: (offering === 'ubuntu' ? ['24.04'] : ['16', '15']).map((version, index) => ({
    id: offering + '-' + version,
    title: offering + ' ' + version,
    created_at: 1775001600 - index * 86400,
    architecture: 'amd64',
    tags: offering === 'ubuntu' ? { os_version: 'Ubuntu ' + version } : { has_site: '0', frappe_version: 'version-' + version },
  })),
})

const failure = (status, message) => Response.json({ message, errors: [{ type: 'SimulationError', message }] }, { status })
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export const fixtureFetch = (scenario, report) => {
  let attempted = false

  return async (input, init = {}) => {
    const url = new URL(input.url ?? input, 'https://simulation.invalid')
    const match = url.pathname.match(/^\/api\/(v2\/)?method\/(central\.api\.[a-z_]+\.[a-z_][a-z0-9_]*)$/)
    const name = match?.[2]
    const params = Object.fromEntries(url.searchParams)
    const reply = (data) => Response.json(match[1] ? { data } : { message: data })
    const respond = (response) => {
      report(name?.split('.').at(-1) ?? 'blocked', response.status)

      return response
    }

    if (url.origin !== 'https://simulation.invalid' || (init.method || input.method || 'GET').toUpperCase() !== 'GET' || !name) {
      return respond(failure(403, 'This action is blocked in the simulator.'))
    }

    await delay(95)

    switch (name) {
      case 'central.api.servers.list_instances':
        return respond(reply(scenario === 'empty' ? [] : ['normal', 'capacity', 'edge'].includes(scenario) ? regions : [paris]))
      case 'central.api.servers.public_ipv4_pricing':
        return respond(reply({ rate: 2, currency: 'USD' }))
      case 'central.api.snapshots.list_snapshots':
        return respond(reply({ snapshots: [] }))
      case 'central.api.ssh_keys.list_team_ssh_keys':
        return respond(reply([{ name: 'demo-key', title: 'Demo workstation', can_change: true }]))
      case 'central.api.images.list_offerings':
        return respond(reply(offerings))
      case 'central.api.images.list_apps':
      case 'central.api.images.list_images': {
        const apps = name.endsWith('list_apps')
        const unavailable = scenario === 'region' || (scenario === 'retry' && !attempted)

        attempted = true

        if (scenario === 'loading') {
          report(apps ? 'list_apps' : 'list_images', 'Loading')
          await delay(6000)
        }
        if (scenario === 'offline') {
          report(apps ? 'list_apps' : 'list_images', 'Offline')
          throw new TypeError('Failed to fetch')
        }
        if (scenario === 'denied') return respond(failure(403, 'You do not have permission to view images for this team.'))
        if (scenario === 'error') return respond(failure(500, 'Internal Server Error'))
        if (unavailable) return respond(failure(417, apps
          ? 'Cargo could not be reached for apps. Review the information you entered. Contact support if you cannot resolve the problem.'
          : "We couldn't reach the selected region. Try again in a few minutes. If the problem continues, contact support."))
        if (scenario === 'missing') return respond(reply(apps ? [] : { items: [], next_offset: null }))
        if (apps) return respond(reply([{ application: 'redis', title: 'Redis', snapshot_id: 'redis-demo', information: 'In-memory data store', os_version: '24.04' }]))

        return respond(reply(builds(params.offering)))
      }
      case 'central.api.images.get_app_requirements':
        return respond(reply({ inputs: [] }))
      case 'central.api.images.eligible_plans': {
        if (scenario === 'partial') return respond(failure(500, 'Plans are unavailable. Try again later.'))

        const full = scenario === 'capacity' && params.region === 'paris'
        const general = [plan('Starter', 12, 1, 2, 40), plan('Growth', 24, 2, 4, 80), plan('Scale', 48, 4, 8, 160)]

        if (scenario === 'edge') general.unshift(plan('International production infrastructure', 1234567.89, 128, 512, 8192))

        return respond(reply({
          team: params.team, cluster: params.region, image_id: params.image_id, currency: 'USD',
          spend_limit_enforced: false, included_transfer_gb: 1024, plans: full ? {} : { General: general },
          capacity: { gated: full, available: !full, unmeasured: false, largest_vm: null },
        }))
      }
      default:
        return respond(failure(403, 'Unknown request blocked.'))
    }
  }
}
