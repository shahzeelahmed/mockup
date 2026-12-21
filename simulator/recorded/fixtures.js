import recording from 'simulated/recording.json'

const blocked = (message) => Response.json({ message, errors: [{ type: 'SimulationError', message }] }, { status: 403 })

export const fixtureFetch = (scenario, report) => async (input, init = {}) => {
  const url = new URL(input.url ?? input, 'https://simulation.invalid')
  const name = url.pathname.split(/[/.]/).pop() || 'blocked'
  const method = (init.method || input.method || 'GET').toUpperCase()
  const respond = (response) => {
    report(name, response.status)

    return response
  }

  if (url.origin !== 'https://simulation.invalid' || method !== 'GET') return respond(blocked('This action is blocked in the simulator.'))

  await new Promise((resolve) => setTimeout(resolve, scenario === 'loading' ? 6000 : 95))

  const replies = recording.replies.filter((item) => item.path === url.pathname)
  const exact = replies.find((item) => item.query === url.search)
  const reply = exact ?? replies[0]

  if (!exact) window.__misses = [...new Set([...(window.__misses ?? []), url.pathname + url.search])]

  if (!reply) return respond(blocked('Unknown request blocked.'))

  return respond(Response.json(reply.body, { status: reply.status }))
}
