import profile from 'simulated/profile.json'

export const channel = profile.id
export const notify = (type, value) => parent.postMessage({ simulator: channel, type, value }, '*')
