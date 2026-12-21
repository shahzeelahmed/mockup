import newServer from '../simulator/profile.json'
import billing from '../simulator/billing/profile.json'
import recorded from '../simulator/recorded/index.js'

export const profiles = [newServer, billing, ...recorded]
export const profileFor = (id) => profiles.find((item) => item.id === id)
export const profileForTarget = (target) => {
  const path = target?.split(/[?#]/)[0].replace(/\/+$/, '')

  return profiles.find((item) => item.target === path)
}
export const simulatorPath = (profile) => '/.dist/' + profile.template.split('/').pop()
export const hasPreview = (audit) => Boolean(profileFor(audit.simulator))
export const sizes = { 320: 640, 390: 844, 768: 1024, 1024: 768, 1280: 800, 1440: 900, 1920: 1080 }

export const previewFor = (input, profile) => {
  if (!input || !profile?.states.some((item) => item.value === input.state) || !profile.anchors.includes(input.anchor)) return null
  if (!['light', 'dark'].includes(input.theme) || !Number.isInteger(input.width) || input.width < 280 || input.width > 2560) return null

  const { state, anchor, theme, width } = input

  return { state, anchor, theme, width }
}
