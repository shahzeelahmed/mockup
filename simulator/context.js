import { ref } from 'vue'
import { notify } from './channel'

const activeTeam = ref('demo')
const blocked = () => notify('notice', 'Simulation only. No changes were made.')

export const useSession = () => ({ activeTeam })
export const useMyProfile = () => ({ profile: ref({ user: 'preview' }) })
export const useServerMapData = () => ({ creations: ref([]), loaded: ref(true), reload: async () => {} })
export const useCapabilities = () => ({ canCreateServer: ref(true), canManageSSHKeys: ref(false) })
export const useBillingSetup = () => ({ paymentMethodRequired: ref(false), welcomeCredit: ref(null) })
export const useSupport = () => ({ openSupport: blocked, open: blocked, getTicketUrl: () => null, canUseInAppTickets: ref(false) })
export const useProvisioningAction = () => ({
  action: ref(null), submitting: ref(false), checking: ref(false), lastCheckedAt: ref(null), stalled: ref(false),
  error: ref(null), submit: blocked, retry: blocked, reset: blocked, refresh: blocked,
})
